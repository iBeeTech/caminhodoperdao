/// <reference types="@cloudflare/workers-types" />
import { badRequest, json, serverError } from "../../_utils/responses";
import { hashPassword } from "../../_utils/passwordHash";
import {
  UserAuthEnv,
  createUserJwt,
  getUserByEmail,
  getUserJwtSecret,
  getUserJwtTtlSeconds,
} from "../../_utils/userAuth";
import {
  MAX_OTP_ATTEMPTS,
  challengeBelongsTo,
  constantTimeEquals,
  getChallenge,
  hmacHex,
  markUsed,
  registerAttempt,
} from "../../_utils/passwordOtp";
import { blockWhenEnrollmentClosed } from "../../_utils/enrollmentGate";

const MIN_PASSWORD_LENGTH = 8;

/**
 * Troca a senha do peregrino com o código do e-mail — POST /api/auth/reset-password.
 *
 * Um passo só (código + senha nova), diferente do painel, que separa "validar
 * código" de "trocar senha". Para o peregrino, uma tela a menos importa mais do
 * que o token intermediário: o código já é de uso único, expira em minutos e
 * queima depois de 5 tentativas erradas.
 *
 * Depois de trocar, a pessoa já sai LOGADA. Ela acabou de provar que lê aquele
 * e-mail — mandá-la de volta à tela de entrada só para digitar de novo o que
 * acabou de escolher é atrito sem ganho.
 *
 * Provar o e-mail também CONFIRMA o cadastro, se ainda não estava confirmado:
 * era o que faltava para quem criou a conta e perdeu o código de confirmação.
 *
 * Todos os modos de falha do código respondem `invalid_or_expired_code`, para
 * não revelar se o challengeId era real (ver forgot-password).
 */
export const onRequestPost: PagesFunction<UserAuthEnv> = async context => {
  let body: { challengeId?: string; code?: string; newPassword?: string } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  const challengeId = body.challengeId?.trim() || "";
  const code = body.code?.trim() || "";
  const newPassword = body.newPassword || "";
  if (!challengeId || !code || !newPassword) return badRequest("missing_fields");
  if (newPassword.length < MIN_PASSWORD_LENGTH) return badRequest("password_too_short");

  const secret = getUserJwtSecret(context.env);
  if (!secret) return serverError("user_jwt_secret_missing");

  try {
    const now = Date.now();
    const challenge = await getChallenge(context.env.DB, challengeId);
    if (
      !challenge ||
      !challengeBelongsTo(challenge, "peregrino") ||
      challenge.used_at ||
      challenge.expires_at <= now
    ) {
      return badRequest("invalid_or_expired_code");
    }
    if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
      return json(429, { error: "too_many_attempts" });
    }

    // Conta a tentativa ANTES de comparar (mesmo motivo do painel: uma
    // requisição interrompida no meio não pode deixar de contar).
    await registerAttempt(context.env.DB, challengeId);

    if (!constantTimeEquals(await hmacHex(code, secret), challenge.code_hash)) {
      return badRequest("invalid_or_expired_code");
    }

    const user = await getUserByEmail(context.env.DB, challenge.email);
    if (!user) {
      await markUsed(context.env.DB, challengeId, now);
      return badRequest("invalid_or_expired_code");
    }

    await context.env.DB.prepare(
      `UPDATE users
          SET password_hash = ?2, updated_at = ?3,
              email_confirmed_at = COALESCE(email_confirmed_at, ?3),
              confirm_code_hash = NULL, confirm_expires_at = NULL, confirm_attempts = 0
        WHERE id = ?1`
    )
      .bind(user.id, await hashPassword(newPassword), now)
      .run();

    // Queimar o desafio é o que garante o uso único.
    await markUsed(context.env.DB, challengeId, now);

    // Com as inscrições encerradas, a porta de entrada fica fechada (mesma
    // regra do login, `_utils/enrollmentGate.ts`): a senha é trocada, mas a
    // sessão não é aberta. Sem isto, "esqueci minha senha" viraria um jeito
    // de entrar com a porta fechada.
    if (await blockWhenEnrollmentClosed(context.env.DB, user.email)) {
      return json(200, { passwordChanged: true, loginBlocked: true });
    }

    // LIMITAÇÃO CONHECIDA (a mesma do painel): o JWT não tem versão, então
    // sessões abertas com a senha antiga seguem válidas até expirar.
    return json(200, {
      passwordChanged: true,
      token: await createUserJwt(
        { sub: user.id, email: user.email, role: "peregrino" },
        secret,
        getUserJwtTtlSeconds(context.env)
      ),
      email: user.email,
    });
  } catch (error) {
    console.error("reset-password (peregrino) falhou:", error);
    return serverError();
  }
};
