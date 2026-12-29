/// <reference types="@cloudflare/workers-types" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { onRequestPost as signup } from "../../functions/api/auth/signup";
import { onRequestGet, onRequestPost } from "../../functions/api/me/termos";
import { createUserJwt } from "../../functions/_utils/userAuth";
import { TERMS_VERSION } from "../../src/data/termos";
import { d1, openSqlite } from "./helpers/sqliteD1";

/** Aceite dos termos: uma linha por conta e versão, como prova (LGPD, art. 8º). */
const SECRET = "segredo-de-teste";
let sqlite: any;
let token: string;

const call = async (handler: any, method: string, body?: unknown, auth = `Bearer ${token}`) => {
  const response: Response = await handler({
    request: new Request("https://exemplo.test/api/me/termos", {
      method,
      headers: { Authorization: auth },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env: { DB: d1(sqlite), USER_JWT_SECRET: SECRET },
  });
  return { status: response.status, data: (await response.json()) as any };
};

beforeEach(async () => {
  sqlite = openSqlite();
  // A 028 também acrescenta uma coluna em registrations.
  sqlite.exec("CREATE TABLE registrations (id TEXT PRIMARY KEY, email TEXT, event_year INTEGER)");
  for (const nome of ["028_create_users", "049_terms_acceptance"]) {
    sqlite.exec(readFileSync(join(__dirname, `../../migrations/${nome}.sql`), "utf8"));
  }
  sqlite.exec(
    `INSERT INTO users (id, email, password_hash, email_confirmed_at, created_at, updated_at)
     VALUES ('u1', 'a@b.c', 'x', 1, 1, 1)`
  );
  token = await createUserJwt({ sub: "u1", email: "a@b.c", role: "peregrino" }, SECRET, 3600);
});

describe("/api/me/termos", () => {
  it("começa sem aceite, registra e não muda a data ao repetir", async () => {
    expect((await call(onRequestGet, "GET")).data.accepted).toBe(false);
    expect((await call(onRequestPost, "POST", { version: TERMS_VERSION })).status).toBe(200);
    const primeira = { ...sqlite.prepare("SELECT * FROM terms_acceptances").get() };
    await call(onRequestPost, "POST", { version: TERMS_VERSION });
    expect(sqlite.prepare("SELECT * FROM terms_acceptances").all().map((r: any) => ({ ...r }))).toEqual([primeira]);
    expect(primeira).toMatchObject({ user_id: "u1", version: TERMS_VERSION });
    expect((await call(onRequestGet, "GET")).data.accepted).toBe(true);
  });

  it("recusa versão que não é a atual e corpo vazio", async () => {
    for (const body of [{ version: "2020-01-01" }, {}, null]) {
      expect((await call(onRequestPost, "POST", body)).status).toBe(409);
    }
    expect((await call(onRequestGet, "GET")).data.accepted).toBe(false);
  });

  it("aceite de versão antiga não vale para a nova", async () => {
    sqlite.exec("INSERT INTO terms_acceptances VALUES ('u1', '2020-01-01', 1)");
    expect((await call(onRequestGet, "GET")).data.accepted).toBe(false);
  });

  it("exige login", async () => {
    expect((await call(onRequestPost, "POST", { version: TERMS_VERSION }, "")).status).toBe(401);
  });
});

describe("cadastro com os termos marcados", () => {
  const cadastrar = async (email: string, termsVersion?: string) => {
    const response: Response = await (signup as any)({
      request: new Request("https://exemplo.test/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({ email, password: "senha-longa-1", termsVersion }),
      }),
      env: { DB: d1(sqlite), USER_JWT_SECRET: SECRET },
      waitUntil: (p: Promise<unknown>) => void p.catch(() => undefined),
    });
    return response.status;
  };
  const aceites = () => sqlite.prepare("SELECT COUNT(*) AS n FROM terms_acceptances").get().n;

  it("guarda o aceite da versão atual e só dela", async () => {
    expect(await cadastrar("nova@b.c", TERMS_VERSION)).toBe(201);
    expect(aceites()).toBe(1);
    expect(await cadastrar("velha@b.c", "2020-01-01")).toBe(201);
    expect(await cadastrar("sem@b.c")).toBe(201);
    expect(aceites()).toBe(1);
  });

  it("sem a tabela dos aceites, a conta é criada do mesmo jeito", async () => {
    sqlite.exec("DROP TABLE terms_acceptances");
    expect(await cadastrar("nova@b.c", TERMS_VERSION)).toBe(201);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM users").get().n).toBe(2);
  });
});
