/// <reference types="@cloudflare/workers-types" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { onRequestPost as transfer } from "../../functions/api/me/registration/transfer";
import { onRequestGet as checkCode } from "../../functions/api/me/registration/code";
import { WALK_DAYS, walkDayEndsAt } from "../../functions/_utils/walkDay";
import { createUserJwt } from "../../functions/_utils/userAuth";

/**
 * Transferência de vaga até o dia da caminhada (decisão de 17/12/2026),
 * mesmo com as inscrições encerradas. Depois do dia: `transfer_closed`.
 */

const SECRET = "segredo-de-teste";

class FakeD1 {
  enrollmentEnabled = 0;
  transfer: Record<string, unknown> | null = null;
  myRegistration: Record<string, unknown> | null = null;
  /** A inscrição da vaga (a que muda de dono). */
  vaga: Record<string, unknown> | null = { status: "PAID", checked_in_at: null };
  writes: string[] = [];

  prepare(query: string) {
    const db = this;
    const stmt = {
      args: [] as any[],
      bind(...args: any[]) {
        stmt.args = args;
        return stmt;
      },
      async first<T>() {
        if (query.includes("FROM feature_flags")) return { enabled: db.enrollmentEnabled } as T;
        if (query.includes("FROM registration_transfers") && query.includes("transfer_code = ?1")) {
          return db.transfer as T | null;
        }
        if (query.includes("FROM registration_transfers")) return null;
        if (query.includes("FROM registrations WHERE id = ?1")) return db.vaga as T | null;
        if (query.includes("FROM registrations")) return db.myRegistration as T | null;
        // Perfil incompleto: é a primeira recusa DEPOIS do prazo no aceite.
        if (query.includes("FROM users WHERE id")) return { id: "u1", email_confirmed_at: 1 } as T;
        return null as T | null;
      },
      async run() {
        db.writes.push(query);
        return { success: true };
      },
      async all<T>() {
        return { results: [] as T[], success: true };
      },
    };
    return stmt as any;
  }
}

async function ctx(DB: FakeD1, body: unknown) {
  const token = await createUserJwt(
    { sub: "u1", email: "ana@exemplo.com", role: "peregrino" },
    SECRET,
    3600
  );
  return {
    request: new Request("https://exemplo.test/api", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
    env: { DB, USER_JWT_SECRET: SECRET, EVENT_YEAR: "2027", EVENT_WALK: "quaresma" },
    waitUntil: () => undefined,
  } as any;
}

const QUARESMA_TRANSFER = {
  id: "t1",
  registration_id: "r1",
  from_user_id: "u9",
  status: "LIBERADA",
  transfer_code: "KJ7T2WQ9",
  event_year: 2027,
  walk: "quaresma",
};

const accept = { action: "accept", code: "KJ7T2WQ9", acceptsTerms: true };

describe("transferência de vaga até o dia da caminhada", () => {
  let db: FakeD1;

  beforeEach(() => {
    db = new FakeD1();
    db.transfer = { ...QUARESMA_TRANSFER };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("aceita depois do fim das inscrições, com a chave fechada", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-20T12:00:00-03:00"));
    const res = await transfer(await ctx(db, accept));
    // Passou do prazo e da chave: a próxima recusa é a do perfil incompleto.
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "incomplete_profile" });
  });

  it("aceita no próprio dia da caminhada, até 23:59 de Brasília", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-06T23:30:00-03:00"));
    const res = await transfer(await ctx(db, accept));
    expect(res.status).toBe(400);
  });

  it("recusa no dia seguinte, sem gravar nada", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-07T00:00:01-03:00"));
    const res = await transfer(await ctx(db, accept));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "transfer_closed" });
    expect(db.writes).toHaveLength(0);
  });

  it("vale o dia da caminhada DA VAGA, não o da edição em andamento", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-05-01T12:00:00-03:00"));
    db.transfer = { ...QUARESMA_TRANSFER, walk: "agosto" };
    const res = await transfer(await ctx(db, accept));
    expect(res.status).toBe(400);
  });

  it("edição sem data que não é a em andamento é tratada como encerrada", async () => {
    db.transfer = { ...QUARESMA_TRANSFER, event_year: 2028 };
    const res = await transfer(await ctx(db, accept));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "transfer_closed" });
  });

  it("vaga que já passou pelo credenciamento não muda de dono", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-06T23:30:00-03:00"));
    db.vaga = { status: "PAID", checked_in_at: "2027-03-06 23:05:00" };
    const res = await transfer(await ctx(db, accept));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "registration_checked_in" });
    expect(db.writes).toHaveLength(0);
  });

  it("vaga de inscrição cancelada não muda de dono", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-20T12:00:00-03:00"));
    db.vaga = { status: "CANCELED", checked_in_at: null };
    const res = await transfer(await ctx(db, accept));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "transfer_registration_inactive" });
  });

  it("a conferência do código já avisa que a caminhada passou", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-08T10:00:00-03:00"));
    const c = await ctx(db, {});
    c.request = new Request("https://exemplo.test/api?code=KJ7T2WQ9", {
      headers: { Authorization: c.request.headers.get("Authorization") },
    });
    const res = await checkCode(c);
    expect(await res.json()).toEqual({ kind: "unusable", reason: "transfer_closed" });
  });

  it("código de edição de ano anterior sem data conhecida é recusado", async () => {
    db.transfer = { ...QUARESMA_TRANSFER, event_year: 2026, walk: "advento" };
    const res = await transfer(await ctx(db, accept));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "transfer_closed" });
  });

  it("quem cede não abre nem libera transferência depois do dia", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-08T10:00:00-03:00"));
    for (const body of [{ action: "create", toName: "Maria Silva" }, { action: "release" }]) {
      const res = await transfer(await ctx(db, body));
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "transfer_closed" });
    }
    expect(db.writes).toHaveLength(0);
  });

  it("quem cede abre transferência com as inscrições encerradas, antes do dia", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-20T12:00:00-03:00"));
    db.myRegistration = { id: "r1", name: "Ana" };
    const res = await transfer(await ctx(db, { action: "create", toName: "Maria Silva" }));
    expect(res.status).toBe(201);
  });
});

describe("datas das caminhadas", () => {
  it("batem com src/data/walks.ts", () => {
    const source = readFileSync(resolve(__dirname, "../../src/data/walks.ts"), "utf8");
    for (const [key, isoDate] of Object.entries(WALK_DAYS)) {
      const [year, walk] = key.split("-");
      const block = source.slice(source.indexOf(`key: "${walk}"`));
      const next = block.slice(0, block.indexOf("key: ", 10) === -1 ? undefined : block.indexOf("key: ", 10));
      expect(next).toContain(`year: ${year}`);
      expect(next).toContain(`isoDate: "${isoDate}"`);
    }
  });

  it("o dia termina às 23:59:59 de Brasília", () => {
    expect(walkDayEndsAt(2027, "quaresma")).toBe(Date.parse("2027-03-07T02:59:59.999Z"));
    expect(walkDayEndsAt(2027, "advento")).toBeNull();
  });
});
