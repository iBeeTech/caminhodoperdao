/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeEach, vi } from "vitest";
import { d1, openSqlite } from "./helpers/sqliteD1";

const superAdmin = { ok: true };
vi.mock("../../functions/_utils/adminAuth", () => ({
  authorizeSuperAdminRequest: vi.fn(async () =>
    superAdmin.ok
      ? { sub: "admin@exemplo.com" }
      : new Response(JSON.stringify({ error: "forbidden_not_super_admin" }), { status: 403 })
  ),
}));

import { onRequest as staffMiddleware } from "../../functions/api/staff/_middleware";
import { onRequestGet as codeGet, onRequestPost as codePost } from "../../functions/api/admin/staff-code";
import { checkStaffCode, newStaffCode, saveStaffCode } from "../../functions/_utils/staffCode";

/**
 * Link da equipe com código (pedido de 18/12/2026): toda rota /api/staff/*
 * passa pelo middleware, e sem código salvo o /staff fica fechado.
 */

let sqlite: any;
let env: any;

beforeEach(() => {
  sqlite = openSqlite();
  sqlite.exec(`CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT);`);
  env = { DB: d1(sqlite) };
  superAdmin.ok = true;
});

async function callStaff(code: string | null, method = "GET") {
  const headers: Record<string, string> = {};
  if (code !== null) headers["X-Staff-Code"] = code;
  const next = vi.fn(async () => new Response("ok", { status: 200 }));
  const res = await staffMiddleware({
    request: new Request("https://x/api/staff/register", { method, headers }),
    env,
    next,
  } as any);
  return { res, next };
}

describe("middleware do /api/staff", () => {
  it("sem código salvo, o cadastro da equipe fica fechado", async () => {
    const { res, next } = await callStaff("QUALQUER");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "staff_closed" });
    expect(next).not.toHaveBeenCalled();
  });

  it("código errado ou ausente é recusado", async () => {
    await saveStaffCode(env.DB, "ABCD2345", "admin@exemplo.com");
    for (const code of [null, "", "ABCD2346", "ABCD234"]) {
      const { res, next } = await callStaff(code);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "invalid_staff_code" });
      expect(next).not.toHaveBeenCalled();
    }
  });

  it("código certo passa, mesmo digitado com minúsculas, espaço ou hífen", async () => {
    await saveStaffCode(env.DB, "ABCD2345", "admin@exemplo.com");
    for (const code of ["ABCD2345", "abcd-2345", " abcd 2345 "]) {
      const { res, next } = await callStaff(code);
      expect(res.status).toBe(200);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });

  it("OPTIONS (pré-voo do navegador) passa sem código", async () => {
    const { next } = await callStaff(null, "OPTIONS");
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("banco ilegível fecha, não abre", async () => {
    sqlite.exec("DROP TABLE app_settings");
    expect(await checkStaffCode(env.DB, "ABCD2345")).toEqual({ ok: false, error: "staff_closed" });
  });

  it("códigos gerados têm 8 letras sem caracteres confusos", () => {
    for (let i = 0; i < 50; i += 1) expect(newStaffCode()).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
  });
});

describe("/api/admin/staff-code", () => {
  const req = (method: string, body?: unknown) =>
    new Request("https://x/api/admin/staff-code", {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });

  it("gera, troca (o antigo para de valer) e desliga", async () => {
    expect(await (await codeGet({ request: req("GET"), env } as any)).json()).toEqual({ code: null });

    const first = (await (await codePost({ request: req("POST", { action: "generate" }), env } as any)).json()).code;
    expect(await checkStaffCode(env.DB, first)).toEqual({ ok: true });

    const second = (await (await codePost({ request: req("POST", { action: "generate" }), env } as any)).json()).code;
    expect(second).not.toBe(first);
    expect(await checkStaffCode(env.DB, first)).toEqual({ ok: false, error: "invalid_staff_code" });
    expect(sqlite.prepare("SELECT updated_by FROM app_settings").get().updated_by).toBe("admin@exemplo.com");

    await codePost({ request: req("POST", { action: "disable" }), env } as any);
    expect(await checkStaffCode(env.DB, second)).toEqual({ ok: false, error: "staff_closed" });
  });

  it("só o admin geral vê e mexe no código", async () => {
    superAdmin.ok = false;
    expect((await codeGet({ request: req("GET"), env } as any)).status).toBe(403);
    expect((await codePost({ request: req("POST", { action: "generate" }), env } as any)).status).toBe(403);
  });
});
