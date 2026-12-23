/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeEach } from "vitest";
import { onRequestPost as login } from "../../functions/api/auth/login";
import { onRequestPost as signup } from "../../functions/api/auth/signup";
import {
  onRequestGet as myRegistration,
  onRequestPost as createRegistration,
} from "../../functions/api/me/registration";
import { onRequestPost as transfer } from "../../functions/api/me/registration/transfer";
import { hashPassword } from "../../functions/_utils/passwordHash";
import { createUserJwt } from "../../functions/_utils/userAuth";

/**
 * Login com as inscrições encerradas (decisão de 17/12/2026).
 *
 * A chave de inscrições (/admin/sistema) barrava também o LOGIN. Isso trancava
 * fora quem já tinha inscrição: a Quaresma fecha as inscrições em 05/02 e a
 * caminhada é em 06/03, e o QR do credenciamento só existe na área logada.
 *
 * Agora: entrar e criar conta são sempre livres (criar conta desde
 * 23/12/2026); a chave barra só a inscrição numa caminhada.
 */

const SECRET = "segredo-de-teste";

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  email_confirmed_at: number | null;
  confirm_expires_at?: number | null;
}

class FakeD1 {
  users: UserRow[] = [];
  enrollmentEnabled = 0;
  bypass: string[] = [];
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
        if (query.includes("FROM feature_flags")) {
          return { enabled: db.enrollmentEnabled } as T;
        }
        if (query.includes("FROM enrollment_bypass")) {
          return (db.bypass.includes(stmt.args[0]) ? { email: stmt.args[0] } : null) as T | null;
        }
        if (query.includes("FROM users WHERE email")) {
          return (db.users.find(u => u.email === stmt.args[0]) ?? null) as T | null;
        }
        if (query.includes("FROM users WHERE id")) {
          return (db.users.find(u => u.id === stmt.args[0]) ?? null) as T | null;
        }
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

function post(body: unknown, token?: string): Request {
  return new Request("https://exemplo.test/api", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

function ctx(DB: FakeD1, body: unknown, token?: string) {
  return {
    request: post(body, token),
    env: {
      DB,
      USER_JWT_SECRET: SECRET,
      // Janela da inscrição aberta, para o teste chegar na chave.
      REGISTRATION_OPEN_AT: "2020-01-01T00:00:00-03:00",
      EVENT_YEAR: "2027",
      EVENT_WALK: "quaresma",
    },
    waitUntil: () => undefined,
  } as any;
}

async function tokenFor(user: UserRow) {
  return createUserJwt({ sub: user.id, email: user.email, role: "peregrino" }, SECRET, 3600);
}

describe("inscrições encerradas", () => {
  let db: FakeD1;
  let maria: UserRow;

  beforeEach(async () => {
    db = new FakeD1();
    db.enrollmentEnabled = 0;
    maria = {
      id: "u1",
      email: "maria@exemplo.com",
      password_hash: await hashPassword("senha-da-maria"),
      email_confirmed_at: 1,
    };
    db.users.push(maria);
  });

  it("quem já tem conta ENTRA normalmente", async () => {
    const res = await login(ctx(db, { email: "maria@exemplo.com", password: "senha-da-maria" }));
    expect(res.status).toBe(200);
    const data = (await res.json()) as { token?: string };
    expect(data.token).toBeTruthy();
  });

  it("senha errada continua recusada igual (nada muda na checagem da senha)", async () => {
    const res = await login(ctx(db, { email: "maria@exemplo.com", password: "outra" }));
    expect(res.status).toBe(401);
  });

  it("criar conta nova é liberada (sem estar na lista de exceção)", async () => {
    const res = await signup(ctx(db, { email: "joao@exemplo.com", password: "senha-do-joao" }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ created: true });
    expect(db.writes.some(q => q.includes("INSERT INTO users"))).toBe(true);
  });

  it("pedir outro código de confirmação também funciona com as inscrições encerradas", async () => {
    db.users.push({
      id: "u2",
      email: "ana@exemplo.com",
      password_hash: await hashPassword("senha-da-ana"),
      email_confirmed_at: null,
    });
    const res = await signup(ctx(db, { email: "ana@exemplo.com", password: "senha-da-ana" }));
    expect(res.status).toBe(201);
    expect(db.writes.some(q => q.includes("UPDATE users"))).toBe(true);
  });

  it("não manda outro código se o último saiu há menos de 1 minuto", async () => {
    db.users.push({
      id: "u4",
      email: "bia@exemplo.com",
      password_hash: await hashPassword("senha-da-bia"),
      email_confirmed_at: null,
      // Código emitido agora: vence daqui a 30 minutos.
      confirm_expires_at: Date.now() + 30 * 60 * 1000,
    } as UserRow);
    const res = await signup(ctx(db, { email: "bia@exemplo.com", password: "senha-da-bia" }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ created: true });
    expect(db.writes).toHaveLength(0);
  });

  it("conta recém-criada ainda não se inscreve com as inscrições encerradas", async () => {
    const joao: UserRow = {
      id: "u3",
      email: "joao@exemplo.com",
      password_hash: await hashPassword("senha-do-joao"),
      email_confirmed_at: 1,
    };
    db.users.push(joao);
    const res = await createRegistration(ctx(db, { acceptsTerms: true }, await tokenFor(joao)));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "enrollment_closed" });
    expect(db.writes).toHaveLength(0);
  });

  it("inscrição nova é barrada com 409 (403 deslogaria a pessoa), sem gravar nada", async () => {
    const res = await createRegistration(ctx(db, { acceptsTerms: true }, await tokenFor(maria)));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "enrollment_closed" });
    expect(db.writes).toHaveLength(0);
  });

  it("a área logada mostra a inscrição como encerrada, sem data de fim", async () => {
    const c = ctx(db, {}, await tokenFor(maria));
    c.env.REGISTRATION_CLOSE_AT = "2099-01-01T00:00:00-03:00";
    c.request = new Request("https://exemplo.test/api", {
      headers: { Authorization: `Bearer ${await tokenFor(maria)}` },
    });
    const res = await myRegistration(c);
    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data).toMatchObject({ isOpen: false, isClosed: true, isForced: false, closesAt: null });
  });

  it("receber uma vaga por transferência NÃO depende da chave (vale até o dia da caminhada)", async () => {
    // Código inexistente: se passou da chave, a recusa é a do código.
    const res = await transfer(
      ctx(db, { action: "accept", code: "ABC123", acceptsTerms: true }, await tokenFor(maria))
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "transfer_not_found" });
    expect(db.writes).toHaveLength(0);
  });

  it("quem está na lista de exceção passa da chave na inscrição", async () => {
    db.bypass.push("maria@exemplo.com");
    // acceptsTerms ausente: se passou da chave, a próxima recusa é a dos termos.
    const res = await createRegistration(ctx(db, {}, await tokenFor(maria)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "terms_not_accepted" });
  });
});

describe("inscrições abertas", () => {
  it("a inscrição passa da chave", async () => {
    const db = new FakeD1();
    db.enrollmentEnabled = 1;
    const user: UserRow = {
      id: "u2",
      email: "ana@exemplo.com",
      password_hash: await hashPassword("senha-da-ana"),
      email_confirmed_at: 1,
    };
    db.users.push(user);
    const res = await createRegistration(ctx(db, {}, await tokenFor(user)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "terms_not_accepted" });
  });
});
