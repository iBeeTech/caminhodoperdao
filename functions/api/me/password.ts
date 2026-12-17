/// <reference types="@cloudflare/workers-types" />
import { badRequest, json, serverError, unauthorized } from "../../_utils/responses";
import { UserAuthEnv, authorizeUserRequest, getUserByEmail } from "../../_utils/userAuth";
import { hashPassword, verifyPassword } from "../../_utils/passwordHash";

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
    // 400, e não 401: a tela trata 401 como sessão vencida e desloga a
    // pessoa — errar a senha atual não pode jogá-la para fora da conta.
    if (!(await verifyPassword(user.password_hash, currentPassword))) {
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
