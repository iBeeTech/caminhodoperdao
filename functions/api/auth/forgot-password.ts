/// <reference types="@cloudflare/workers-types" />
import { badRequest, json, serverError } from "../../_utils/responses";
import { isValidEmail } from "../../_utils/validation";
import { EmailEnv, sendEmail } from "../../_utils/email";
import { UserAuthEnv, getUserByEmail, getUserJwtSecret } from "../../_utils/userAuth";
import {
  MAX_REQUESTS_PER_EMAIL,
  MAX_REQUESTS_PER_IP,
  OTP_TTL_MS,
  RATE_WINDOW_MS,
  countRecentRequestsByEmail,
  countRecentRequestsByIp,
  createChallenge,
  generateChallengeId,
  generateOtpCode,
  hmacHex,
  purgeExpiredChallenges,
} from "../../_utils/passwordOtp";

type Env = UserAuthEnv & EmailEnv;

/**
 * "Esqueci minha senha" do PEREGRINO — POST /api/auth/forgot-password.
 *
 * Mesmo molde do painel (`api/admin/forgot-password.ts`), decidido em
 * 03/08/2026: código de 6 dígitos por e-mail, guardado em HMAC, com limite de
 * pedidos. A diferença é o público: o desafio nasce com `scope = 'peregrino'`
 * (migration 040) e só a tela do peregrino o aceita.
 *
 * Resposta sempre igual, exista a conta ou não — o formulário não pode virar
 * um detector de quem tem cadastro (a lista de quem vai a um evento religioso
 * é justamente o tipo de dado que não se entrega). Por isso também o envio vai
 * em waitUntil: o tempo de resposta não denuncia nada.
 *
 * Não é barrado pela flag `enrollment` (inscrições encerradas): trocar a senha
 * não abre porta nenhuma, e quem precisa entrar depois que a inscrição reabrir
 * não deveria ter de esperar por isso.
 */
export const onRequestPost: PagesFunction<Env> = async context => {
  let body: { email?: string } = {};
  try {
    body = (await context.request.json()) as { email?: string };
  } catch {
    return badRequest("invalid_json");
  }

  const email = body.email?.trim().toLowerCase() || "";
  if (!email || !isValidEmail(email)) return badRequest("invalid_email");

  const secret = getUserJwtSecret(context.env);
  if (!secret) {
    console.error("forgot-password (peregrino): segredo ausente para o HMAC do código.");
    return serverError("user_jwt_secret_missing");
  }

  try {
    const now = Date.now();
    const since = now - RATE_WINDOW_MS;
    const requestIp = context.request.headers.get("CF-Connecting-IP") || "unknown";

    const [byIp, byEmail] = await Promise.all([
      countRecentRequestsByIp(context.env.DB, requestIp, since),
      countRecentRequestsByEmail(context.env.DB, email, since),
    ]);
    if (byIp >= MAX_REQUESTS_PER_IP || byEmail >= MAX_REQUESTS_PER_EMAIL) {
      return json(429, { error: "too_many_requests" });
    }

    // Entra na mesma tabela dos pedidos do painel, para os contadores acima
    // valerem, mas JÁ ATENDIDO: a fila de /admin/pedidos-senha é a dos admins
    // e não deve se encher com pedidos que o próprio peregrino resolve.
    await context.env.DB.prepare(
      `INSERT INTO password_reset_requests (email, requested_at, request_ip, handled_at, handled_by)
       VALUES (?1, ?2, ?3, ?2, 'peregrino-otp')`
    )
      .bind(email, now, requestIp)
      .run();
    await purgeExpiredChallenges(context.env.DB, now);

    const user = await getUserByEmail(context.env.DB, email);

    // O MESMO trabalho exista a conta ou não (code review de 17/12/2026): HMAC
    // e gravação do desafio nos dois casos. Antes, e-mail desconhecido saía
    // mais cedo, e o tempo de resposta denunciava quem tem cadastro. O desafio
    // de e-mail sem conta nunca serve: reset-password não acha a conta e
    // responde "código inválido".
    const challengeId = generateChallengeId();
    const code = generateOtpCode();
    await createChallenge(context.env.DB, {
      id: challengeId,
      email,
      codeHash: await hmacHex(code, secret),
      requestIp,
      now,
      scope: "peregrino",
    });

    if (!user) return json(200, { challengeId });

    context.waitUntil(sendResetEmail(context.env, email, code));
    return json(200, { challengeId });
  } catch (error) {
    console.error("forgot-password (peregrino) falhou:", error);
    return serverError();
  }
};

async function sendResetEmail(env: Env, to: string, code: string): Promise<void> {
  const minutes = Math.round(OTP_TTL_MS / 60000);
  await sendEmail(env, {
    to,
    subject: `${code} é o seu código para criar uma senha nova`,
    bodyHtml: `
      <p style="font-size:16px;line-height:1.6;margin:0 0 16px;">Olá,</p>
      <p style="font-size:16px;line-height:1.6;margin:0 0 24px;">
        Recebemos um pedido para criar uma senha nova na sua conta do Caminho do Perdão.
        Use o código abaixo:
      </p>
      <p style="font-size:34px;letter-spacing:10px;font-weight:bold;text-align:center;margin:0 0 24px;color:#7a5c2e;">
        ${code}
      </p>
      <p style="font-size:15px;line-height:1.6;margin:0 0 8px;">
        O código vale por <strong>${minutes} minutos</strong> e só pode ser usado uma vez.
      </p>
      <p style="font-size:15px;line-height:1.6;margin:0;color:#6b6b6b;">
        Se não foi você que pediu, ignore este e-mail — sua senha continua a mesma.
      </p>`,
    bodyText: [
      "Olá,",
      "",
      "Recebemos um pedido para criar uma senha nova na sua conta do Caminho do Perdão.",
      `Seu código é: ${code}`,
      "",
      `O código vale por ${minutes} minutos e só pode ser usado uma vez.`,
      "Se não foi você que pediu, ignore este e-mail — sua senha continua a mesma.",
    ].join("\n"),
  });
}
