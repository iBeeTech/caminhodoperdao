/// <reference types="@cloudflare/workers-types" />
import { badRequest, json, serverError } from "../../_utils/responses";
import { isValidEmail } from "../../_utils/validation";
import {
  UserAuthEnv,
  createUserJwt,
  getUserByEmail,
  getUserJwtSecret,
  getUserJwtTtlSeconds,
} from "../../_utils/userAuth";
import { constantTimeEquals, hmacHex } from "../../_utils/passwordOtp";
import { verifyPassword } from "../../_utils/passwordHash";

const MAX_CONFIRM_ATTEMPTS = 5;

/**
 * Confirma o e-mail com o código de 6 dígitos e já devolve a sessão, para a
 * pessoa não ter de digitar a senha logo depois de tê-la criado.
 *
 * ⚠️ Pede também a SENHA (code review de 17/12/2026), por dois motivos:
 * - antes, uma conta JÁ confirmada devolvia a sessão para qualquer
 *   `{ email, code }`, sem conferir nada — bastava saber o e-mail de alguém
 *   para entrar na conta dele;
 * - o cadastro não confirmado pode ser começado por qualquer um com o e-mail
 *   de outra pessoa. Exigir a senha gravada garante que quem confirma é quem
 *   escolheu a senha; o dono do e-mail que não a conhece usa "Esqueci minha
 *   senha", que confirma o e-mail e troca a senha.
 *
 * Os modos de falha do código respondem `invalid_or_expired_code`. Separar "conta
 * não existe" de "código errado" diria a quem tenta se aquele e-mail tem
 * cadastro, desfazendo o cuidado que o signup toma.
 */
export const onRequestPost: PagesFunction<UserAuthEnv> = async context => {
  let body: { email?: string; code?: string; password?: string } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  const email = body.email?.trim().toLowerCase() || "";
  const code = body.code?.trim() || "";
  const password = body.password || "";
  if (!email || !isValidEmail(email) || !code || !password) return badRequest("missing_fields");

  const secret = getUserJwtSecret(context.env);
  if (!secret) return serverError("user_jwt_secret_missing");

  try {
    const now = Date.now();
    const user = await getUserByEmail(context.env.DB, email);

    if (!user) return badRequest("invalid_or_expired_code");

    // Já confirmado: não é erro, e reenviar a sessão evita travar quem clicou
    // duas vezes ou voltou na tela — MAS só com a senha certa. Sem isto, este
    // endpoint era um login sem senha para qualquer conta confirmada.
    if (user.email_confirmed_at) {
      if (!(await verifyPassword(user.password_hash, password))) {
        return badRequest("invalid_or_expired_code");
      }
      return json(200, { token: await issueToken(context.env, user.id, user.email, secret) });
    }

    if (!user.confirm_code_hash || !user.confirm_expires_at || user.confirm_expires_at <= now) {
      return badRequest("invalid_or_expired_code");
    }
    if (user.confirm_attempts >= MAX_CONFIRM_ATTEMPTS) {
      return json(429, { error: "too_many_attempts" });
    }

    // Conta a tentativa ANTES de comparar: contando depois, uma requisição
    // abortada no meio não seria contabilizada, e repetir isso em volume
    // devolveria as tentativas ilimitadas que o teto existe para impedir.
    await context.env.DB.prepare(
      "UPDATE users SET confirm_attempts = confirm_attempts + 1 WHERE id = ?1"
    )
      .bind(user.id)
      .run();

    if (!constantTimeEquals(await hmacHex(code, secret), user.confirm_code_hash)) {
      return badRequest("invalid_or_expired_code");
    }

    // Código certo, senha diferente da gravada: o cadastro foi começado com
    // outra senha (talvez por outra pessoa). Não confirma; a tela orienta a
    // usar "Esqueci minha senha". Só chega aqui quem tem o código do e-mail,
    // então dizer o motivo não revela nada a quem está de fora.
    if (!(await verifyPassword(user.password_hash, password))) {
      return badRequest("password_mismatch");
    }

    // Limpa o código ao confirmar: guardá-lo depois de usado só cria material
    // para vazar, e o uso único depende de ele sumir.
    await context.env.DB.prepare(
      `UPDATE users
          SET email_confirmed_at = ?2, confirm_code_hash = NULL,
              confirm_expires_at = NULL, confirm_attempts = 0, updated_at = ?2
        WHERE id = ?1`
    )
      .bind(user.id, now)
      .run();

    return json(200, { token: await issueToken(context.env, user.id, user.email, secret) });
  } catch (error) {
    console.error("confirm-email falhou:", error);
    return serverError();
  }
};

function issueToken(
  env: UserAuthEnv,
  id: string,
  email: string,
  secret: string
): Promise<string> {
  return createUserJwt(
    { sub: id, email, role: "peregrino" },
    secret,
    getUserJwtTtlSeconds(env)
  );
}
