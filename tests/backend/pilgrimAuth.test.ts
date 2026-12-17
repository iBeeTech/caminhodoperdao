/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeEach } from "vitest";
import { onRequestPost as confirmEmail } from "../../functions/api/auth/confirm-email";
import { onRequestPost as signup } from "../../functions/api/auth/signup";
import { hashPassword, verifyPassword } from "../../functions/_utils/passwordHash";
import { hmacHex } from "../../functions/_utils/passwordOtp";

/**
 * Conta do peregrino — regressões do code review de 17/12/2026:
 * - confirm-email devolvia sessão para QUALQUER conta já confirmada, sem senha;
 * - refazer o cadastro de conta não confirmada trocava a senha, e quem sabia o
 *   e-mail da vítima ficava com a senha da conta dela.
 */

const SECRET = "segredo-de-teste";

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  email_confirmed_at: number | null;
  confirm_code_hash: string | null;
  confirm_expires_at: number | null;
  confirm_attempts: number;
}

class UsersD1 {
  users: UserRow[] = [];
  prepare(query: string) {
    const db = this;
    const stmt = {
      args: [] as any[],
      bind(...args: any[]) {
        stmt.args = args;
        return stmt;
      },
      async first<T>() {
        if (query.includes("FROM users WHERE email")) {
          return (db.users.find(u => u.email === stmt.args[0]) ?? null) as T | null;
        }
        if (query.includes("FROM feature_flags")) return null as T | null;
        if (query.includes("FROM enrollment_bypass")) return null as T | null;
        return null as T | null;
      },
      async run() {
        const [id] = stmt.args;
        const user = db.users.find(u => u.id === id);
        if (query.includes("confirm_attempts = confirm_attempts + 1") && user) {
          user.confirm_attempts += 1;
        } else if (query.includes("SET email_confirmed_at") && user) {
          user.email_confirmed_at = stmt.args[1];
          user.confirm_code_hash = null;
        } else if (query.includes("SET confirm_code_hash") && user) {
          user.confirm_code_hash = stmt.args[1];
          user.confirm_expires_at = stmt.args[2];
          user.confirm_attempts = 0;
        } else if (query.includes("SET password_hash")) {
          throw new Error("signup não pode trocar a senha de conta existente");
        }
        return { success: true };
      },
    };
    return stmt as any;
  }
}

function post(body: unknown): Request {
  return new Request("https://exemplo.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function context(DB: UsersD1, body: unknown) {
  return {
    request: post(body),
    env: { DB, USER_JWT_SECRET: SECRET },
    waitUntil: () => undefined,
  } as any;
}

describe("confirm-email", () => {
  let db: UsersD1;

  beforeEach(async () => {
    db = new UsersD1();
    db.users.push({
      id: "u1",
      email: "maria@exemplo.com",
      password_hash: await hashPassword("senha-da-maria"),
      email_confirmed_at: 1,
      confirm_code_hash: null,
      confirm_expires_at: null,
      confirm_attempts: 0,
    });
  });

  it("conta já confirmada NÃO abre sessão sem a senha certa", async () => {
    const semSenha = await confirmEmail(context(db, { email: "maria@exemplo.com", code: "000000" }));
    expect(semSenha.status).toBe(400);

    const senhaErrada = await confirmEmail(
      context(db, { email: "maria@exemplo.com", code: "000000", password: "chute" })
    );
    expect(senhaErrada.status).toBe(400);
    expect(await senhaErrada.json()).not.toHaveProperty("token");
  });

  it("conta já confirmada com a senha certa recebe a sessão (clique duplo)", async () => {
    const res = await confirmEmail(
      context(db, { email: "maria@exemplo.com", code: "000000", password: "senha-da-maria" })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveProperty("token");
  });

  it("código certo com senha diferente da gravada não confirma", async () => {
    db.users[0].email_confirmed_at = null;
    db.users[0].confirm_code_hash = await hmacHex("123456", SECRET);
    db.users[0].confirm_expires_at = Date.now() + 60_000;

    const res = await confirmEmail(
      context(db, { email: "maria@exemplo.com", code: "123456", password: "outra-senha" })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "password_mismatch" });
    expect(db.users[0].email_confirmed_at).toBeNull();
  });
});

describe("signup de conta não confirmada", () => {
  it("manda código novo e mantém a senha gravada", async () => {
    const db = new UsersD1();
    db.users.push({
      id: "u1",
      email: "maria@exemplo.com",
      password_hash: await hashPassword("senha-da-maria"),
      email_confirmed_at: null,
      confirm_code_hash: "antigo",
      confirm_expires_at: 0,
      confirm_attempts: 3,
    });

    const res = await signup(context(db, { email: "maria@exemplo.com", password: "senha-do-intruso" }));
    expect(res.status).toBe(201);
    expect(db.users[0].confirm_code_hash).not.toBe("antigo");
    expect(db.users[0].confirm_attempts).toBe(0);
    expect(await verifyPassword(db.users[0].password_hash, "senha-da-maria")).toBe(true);
  });
});
