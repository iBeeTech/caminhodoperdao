/// <reference types="@cloudflare/workers-types" />
import { badRequest, json, serverError, unauthorized } from "../../_utils/responses";
import { UserAuthEnv, authorizeUserRequest, getUserByEmail } from "../../_utils/userAuth";
import { hashPassword, verifyPassword } from "../../_utils/passwordHash";
import { RATE_WINDOW_MS } from "../../_utils/passwordOtp";

/** Tentativas erradas da senha atual, por conta, dentro de RATE_WINDOW_MS. */
const MAX_WRONG_CURRENT_PASSWORD = 5;

const MIN_PASSWORD_LENGTH = 8;

/**
 * Trocar a senha de dentro da conta — POST /api/me/password.
 *
 * Pede a senha ATUAL: a sessão do peregrino dura 30 dias, e um celular
 * emprestado com a sessão aberta não pode virar a troca de senha da conta.
 * Quem esqueceu a atual usa "Esqueci minha senha" na tela de entrada.
 */
export const onRequestPost: PagesFunction<UserAuthEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { currentPassword?: string; newPassword?: string } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  const currentPassword = body.currentPassword || "";
  const newPassword = body.newPassword || "";
  if (!currentPassword || !newPassword) return badRequest("missing_fields");
  if (newPassword.length < MIN_PASSWORD_LENGTH) return badRequest("password_too_short");

  try {
    const user = await getUserByEmail(context.env.DB, auth.email);
    if (!user || user.id !== auth.sub) return unauthorized("invalid_session");
    /**
     * Limite de tentativas (code review de 17/12/2026): sem ele, quem está
     * com a sessão aberta de outra pessoa poderia chutar a senha atual sem
     * parar. As tentativas erradas vão para `password_reset_requests` (a mesma
     * trilha do "esqueci minha senha"), marcadas como já atendidas, com a
     * chave `senha-atual:<id>` no lugar do e-mail e sem IP — assim elas não
     * entram nos contadores por e-mail e por IP do "esqueci minha senha".
     */
    const attemptKey = `senha-atual:${user.id}`;
    const now = Date.now();
    const recent = await context.env.DB.prepare(
      "SELECT COUNT(*) AS total FROM password_reset_requests WHERE email = ?1 AND requested_at > ?2"
    )
      .bind(attemptKey, now - RATE_WINDOW_MS)
      .first<{ total: number }>();
    if ((recent?.total ?? 0) >= MAX_WRONG_CURRENT_PASSWORD) {
      return json(429, { error: "too_many_attempts" });
    }

    // 400, e não 401: a tela trata 401 como sessão vencida e desloga a
    // pessoa — errar a senha atual não pode jogá-la para fora da conta.
    if (!(await verifyPassword(user.password_hash, currentPassword))) {
      await context.env.DB.prepare(
        `INSERT INTO password_reset_requests (email, requested_at, request_ip, handled_at, handled_by)
         VALUES (?1, ?2, NULL, ?2, 'senha-atual-errada')`
      )
        .bind(attemptKey, now)
        .run();
      return badRequest("invalid_current_password");
    }

    await context.env.DB.prepare("UPDATE users SET password_hash = ?2, updated_at = ?3 WHERE id = ?1")
      .bind(user.id, await hashPassword(newPassword), Date.now())
      .run();

    return json(200, { success: true });
  } catch (error) {
    console.error("POST /api/me/password falhou:", error);
    return serverError();
  }
};
