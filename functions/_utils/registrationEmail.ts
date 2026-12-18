/// <reference types="@cloudflare/workers-types" />
import { EmailEnv, sendEmail } from "./email";
import { ensureCheckinToken } from "./checkin";
import { Walk, isWalk, walkLabel } from "./eventYear";
import { qrPng, toBase64 } from "./qrPng";

/**
 * E-mail "inscrição confirmada", com o QR do credenciamento dentro.
 *
 * Quando sai: uma vez, no instante em que a inscrição passa a PAGA. Quem chama
 * é quem fez a passagem — webhook da Woovi, consulta de status, reconcile-pix e
 * a reativação de pagamento atrasado no admin — e só quando o resultado foi
 * `paid` (registrationPayment.ts / latePayments.ts). Esses UPDATEs são
 * condicionais, então um aviso repetido da Woovi volta `already_paid` e não
 * manda de novo. Também sai para equipe e cortesia (sem PIX), na criação, e
 * para quem recebe uma vaga transferida.
 *
 * Falhou? (migration 047) Cada tentativa fica registrada na inscrição. O
 * reenvio automático (`reenviarEmailsQueFalharam`) tenta de novo até
 * MAX_TENTATIVAS vezes, com ESPERA_ENTRE_TENTATIVAS_MS entre uma e outra, e o
 * admin pode reenviar por um botão. Inscrição paga antes da 047 tem 0
 * tentativas e nunca entra no reenvio automático.
 *
 * Para quem vai: o e-mail da inscrição. Na inscrição de dependente esse e-mail
 * já é o do titular (migration 046), então quem inscreveu os pais recebe um
 * e-mail por pessoa, cada um com o QR daquela pessoa.
 *
 * ⚠️ Nunca lança. Falhar o e-mail não pode desfazer nem atrasar a confirmação
 * do pagamento: o QR continua em "Ver meu QR Code" de qualquer jeito.
 */

export interface RegistrationEmailEnv extends EmailEnv {
  DB: D1Database;
  SITE_URL?: string;
}

const SITE_PADRAO = "https://caminhodoperdao.com.br";
const QR_CONTENT_ID = "qr-credenciamento";
/** Mesmo caminho do QR da tela (src/utils/checkin/qrToken.ts). */
const CHECKIN_READER_PATH = "/admin/credenciamento/qr";
/** Datas do admin vêm como "AAAA-MM-DD"; qualquer outra coisa sai do e-mail. */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

interface RegistrationRow {
  id: string;
  name: string;
  email: string | null;
  status: string;
  registration_number: string | null;
  event_year: number | null;
  walk: string | null;
  sleep_at_monastery: number | null;
  dependent_id: string | null;
  registered_by_user_id: string | null;
  user_id: string | null;
  is_staff: number | null;
  payment_provider: string | null;
  /** Lido à parte (migration 047). */
  confirmation_email_reason?: string | null;
}

const MOTIVOS: readonly MotivoDaConfirmacao[] = ["pagamento", "transferencia", "equipe", "cortesia", "confirmada"];

function isMotivo(value: unknown): value is MotivoDaConfirmacao {
  return typeof value === "string" && (MOTIVOS as readonly string[]).includes(value);
}

/** Motivo gravado no último envio "novo"; null sem a 047. */
async function lerMotivoGuardado(DB: D1Database, id: string): Promise<string | null> {
  try {
    const row = await DB.prepare("SELECT confirmation_email_reason AS r FROM registrations WHERE id = ?1")
      .bind(id)
      .first<{ r: string | null }>();
    return row?.r ?? null;
  } catch {
    return null;
  }
}

/** Tentativas do reenvio automático, contando a primeira. */
export const MAX_TENTATIVAS = 5;
/** Espera do reenvio automático depois de uma tentativa. */
export const ESPERA_ENTRE_TENTATIVAS_MS = 10 * 60 * 1000;
/** Trava do botão do admin contra clique duplo. */
const ESPERA_REENVIO_ADMIN_MS = 60 * 1000;

interface WalkRow {
  edition_label: string | null;
  details: string | null;
  event_date: string | null;
  arrival_date: string | null;
  schedule_arrival: string | null;
  schedule_walk: string | null;
}

/** O que o e-mail mostra. Separado do envio para o teste conferir o texto. */
export interface ConfirmationData {
  personName: string;
  /**
   * Inscrição de dependente: nome do titular (quem recebe o e-mail), ou "" se
   * a conta não tem nome. null na inscrição da própria pessoa.
   */
  ownerName: string | null;
  registrationNumber: string;
  walkName: string;
  /** "AAAA-MM-DD" ou null quando o admin ainda não pôs a data. */
  eventDate: string | null;
  /** Só para quem vai pernoitar no mosteiro, quando há data de chegada. */
  arrivalDate: string | null;
  /** Linhas do cronograma que falam do credenciamento. */
  checkinLines: string[];
  siteUrl: string;
  /** Por que a vaga ficou confirmada agora. Muda só a frase de abertura. */
  motivo?: MotivoDaConfirmacao;
  /**
   * Inscrição sem conta no site (equipe pelo /staff, cortesia criada no
   * admin): o e-mail não manda procurar o QR em Meu Caminho, que ela não tem.
   */
  semConta?: boolean;
}

/**
 * "pagamento" (PIX confirmado), "transferencia" (recebeu a vaga de alguém),
 * "equipe" ou "cortesia" (vaga gratuita, sem PIX). "confirmada" é a frase
 * neutra do reenvio quando não se sabe o motivo (inscrição paga antes da 047).
 */
export type MotivoDaConfirmacao = "pagamento" | "transferencia" | "equipe" | "cortesia" | "confirmada";

/**
 * - "novo": a inscrição acabou de ficar confirmada; zera o histórico de
 *   tentativas (a linha pode ter sido reaproveitada de uma inscrição antiga).
 * - "automatico": reenvio sozinho; só se a última tentativa falhou, já passou
 *   a espera e não chegou ao limite.
 * - "admin": botão do admin; manda mesmo se já foi, com trava de 1 minuto.
 */
export type ModoDeEnvio = "novo" | "automatico" | "admin";

/** Como terminou uma chamada de envio. */
export type ResultadoDoEnvio =
  | "enviado"
  | "falhou"
  | "sem_email"
  | "nao_confirmada"
  | "aguarde"
  | "nada_a_fazer";

export function siteBase(env: { SITE_URL?: string }): string {
  return (env.SITE_URL || SITE_PADRAO).replace(/\/$/, "");
}

export function checkinQrText(site: string, token: string): string {
  return `${site}${CHECKIN_READER_PATH}?t=${encodeURIComponent(token)}`;
}

/** "2027-03-06" → "6 de março de 2027". */
export function dataPorExtenso(isoDay: string): string {
  const label = new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return label.replace(/^1 de /, "1º de ");
}

/**
 * "Caminhada Quaresmal 2027 (1ª edição)". O admin guarda só o ordinal em
 * edition_label ("1ª", "20ª"), não o nome; e montar o nome sem artigo evita
 * "na Caminho do Perdão".
 */
export function nomeDaCaminhada(walk: Walk, year: number | null, editionLabel: string | null): string {
  const base = `${walkLabel(walk)}${year ? ` ${year}` : ""}`;
  const ordinal = editionLabel?.trim();
  return ordinal ? `${base} (${ordinal} edição)` : base;
}

/** Linhas do cronograma que citam o credenciamento (ex.: "3h - Início do credenciamento"). */
export function linhasDoCredenciamento(...textos: Array<string | null>): string[] {
  return textos
    .flatMap((texto) => (texto ? texto.split("\n") : []))
    .map((linha) => linha.trim())
    .filter((linha) => /credenciamento/i.test(linha));
}

export function montarEmailDeConfirmacao(data: ConfirmationData): {
  subject: string;
  bodyHtml: string;
  bodyText: string;
} {
  const nome = data.personName.trim() || "peregrino(a)";
  const dependente = data.ownerName !== null;
  const titular = data.ownerName?.trim() ?? "";
  const saudacao = dependente ? (titular ? `Olá, ${titular}!` : "Olá!") : `Olá, ${nome}!`;
  const quando = data.eventDate && ISO_DAY.test(data.eventDate) ? `, ${dataPorExtenso(data.eventDate)}` : "";
  const abertura =
    data.motivo === "transferencia"
      ? "A vaga que transferiram para você está confirmada no seu nome, com um QR code novo."
      : data.motivo === "equipe"
        ? "Sua inscrição na equipe está confirmada."
        : data.motivo === "cortesia"
          ? "Sua inscrição de cortesia está confirmada."
          : data.motivo === "confirmada"
            ? dependente
              ? `A inscrição de ${nome}, que você fez pela sua conta, está confirmada.`
              : "Sua inscrição está confirmada."
            : dependente
        ? `Recebemos o PIX, e a inscrição de ${nome}, que você fez pela sua conta, está confirmada.`
        : "Recebemos o seu PIX, e a sua inscrição está confirmada.";
  const pernoite = data.arrivalDate && ISO_DAY.test(data.arrivalDate)
    ? `Pernoite no mosteiro: chegada em ${dataPorExtenso(data.arrivalDate)}.`
    : null;
  const deQuem = dependente ? `o QR de ${nome}` : "o seu QR";
  const meuQr = `${data.siteUrl}/meu-qr`;
  const guarde = data.semConta
    ? "Tire um print ou guarde este e-mail: no local o sinal de celular pode ser fraco."
    : `Tire um print ou guarde este e-mail: no local o sinal de celular pode ser fraco. ${cap(deQuem)} também fica no site, em Meu Caminho: toque na sua foto (ou inicial), no alto da tela, e em "Ver meu QR Code".`;

  const fatos = [
    `Nome: ${nome}`,
    `Número da inscrição: ${data.registrationNumber}`,
    `Caminhada: ${data.walkName}${quando}`,
    ...(pernoite ? [pernoite] : []),
    ...data.checkinLines,
  ];

  const subject = dependente
    ? `Inscrição de ${nome} confirmada — nº ${data.registrationNumber}`
    : `Inscrição confirmada — nº ${data.registrationNumber}`;

  const bodyHtml = `
      <p>${escaparHtml(saudacao)}</p>
      <p>${escaparHtml(abertura)}</p>
      <ul style="padding-left:18px;line-height:1.7;">
        ${fatos.map((fato) => `<li>${escaparHtml(fato)}</li>`).join("\n        ")}
      </ul>
      <p><strong>Mostre este QR code no credenciamento</strong>, no dia da caminhada:</p>
      <p style="text-align:center;">
        <img src="cid:${QR_CONTENT_ID}" width="240" height="240" alt="QR code do credenciamento de ${escaparHtml(nome)}" style="display:inline-block;border:1px solid #e5e0d8;border-radius:8px;" />
      </p>
      <p>${escaparHtml(guarde)}</p>
      <p>O QR é pessoal. Não repasse: quem tiver a imagem faz o credenciamento no lugar de ${escaparHtml(nome)}.
      Se a vaga for transferida, este QR deixa de valer e quem recebe ganha um novo.</p>
      ${data.semConta ? "" : `<p><a href="${meuQr}">Abrir meu QR Code no site</a></p>`}
    `;

  const bodyText = [
    saudacao,
    "",
    abertura,
    "",
    ...fatos.map((fato) => `- ${fato}`),
    "",
    "Mostre o QR code (imagem anexa a este e-mail) no credenciamento, no dia da caminhada.",
    guarde,
    "",
    `O QR é pessoal. Não repasse: quem tiver a imagem faz o credenciamento no lugar de ${nome}. Se a vaga for transferida, este QR deixa de valer e quem recebe ganha um novo.`,
    ...(data.semConta ? [] : ["", meuQr]),
  ].join("\n");

  return { subject, bodyHtml, bodyText };
}

/**
 * Monta e manda o e-mail da inscrição confirmada. Nunca lança.
 *
 * O motivo "pagamento" vira "equipe" ou "cortesia" sozinho quando a inscrição
 * é uma vaga gratuita, então o reenvio não precisa saber de onde ela veio.
 */
export async function enviarEmailDeInscricaoConfirmada(
  env: RegistrationEmailEnv,
  registrationId: string,
  motivo: MotivoDaConfirmacao = "pagamento",
  modo: ModoDeEnvio = "novo"
): Promise<ResultadoDoEnvio> {
  try {
    const reg = await env.DB.prepare(
      `SELECT id, name, email, status, registration_number, event_year, walk, sleep_at_monastery,
              dependent_id, registered_by_user_id, user_id, is_staff, payment_provider
         FROM registrations WHERE id = ?1`
    )
      .bind(registrationId)
      .first<RegistrationRow>();

    if (reg) reg.confirmation_email_reason = await lerMotivoGuardado(env.DB, reg.id);
    if (!reg || reg.status !== "PAID" || !reg.registration_number) {
      console.warn(`E-mail de confirmação não enviado: inscrição ${registrationId} não está paga.`);
      return "nao_confirmada";
    }
    const email = reg.email?.trim();
    if (!email) {
      console.warn(`E-mail de confirmação não enviado: inscrição ${registrationId} sem e-mail.`);
      return "sem_email";
    }

    const gratuita = reg.payment_provider === "cortesia";
    const motivoFinal: MotivoDaConfirmacao =
      modo !== "novo" && isMotivo(reg.confirmation_email_reason)
        ? reg.confirmation_email_reason
        : motivo === "pagamento" && gratuita
          ? reg.is_staff
            ? "equipe"
            : "cortesia"
          : modo !== "novo"
            ? // Reenvio sem motivo guardado (paga antes da 047): não dá para
              // afirmar que houve PIX (pode ter sido transferência).
              "confirmada"
            : motivo;

    const claim = await registrarTentativa(env.DB, reg.id, modo, motivoFinal);
    if (claim !== "ok") return claim;

    const token = await ensureCheckinToken(env.DB, reg.id);
    if (!token) {
      await registrarResultado(env.DB, reg.id, "sem_token");
      console.warn(`E-mail de confirmação não enviado: inscrição ${registrationId} sem token de QR.`);
      return "falhou";
    }

    const walk: Walk = isWalk(reg.walk) ? reg.walk : "agosto";
    const walkRow = reg.event_year ? await readWalk(env.DB, reg.event_year, walk) : null;
    const ownerName =
      reg.dependent_id && reg.registered_by_user_id
        ? await readOwnerName(env.DB, reg.registered_by_user_id)
        : null;

    const site = siteBase(env);
    const { subject, bodyHtml, bodyText } = montarEmailDeConfirmacao({
      personName: reg.name,
      ownerName: reg.dependent_id ? ownerName ?? "" : null,
      registrationNumber: reg.registration_number,
      walkName: nomeDaCaminhada(walk, reg.event_year, walkRow?.edition_label ?? null),
      eventDate: walkRow?.event_date?.trim() || null,
      arrivalDate: reg.sleep_at_monastery ? walkRow?.arrival_date?.trim() || null : null,
      // A Quaresma 2027 guarda o credenciamento em "details" (migration 045);
      // agosto, no cronograma do dia.
      checkinLines: linhasDoCredenciamento(
        walkRow?.details ?? null,
        walkRow?.schedule_arrival ?? null,
        walkRow?.schedule_walk ?? null
      ),
      siteUrl: site,
      motivo: motivoFinal,
      semConta: !reg.user_id && !reg.registered_by_user_id,
    });

    const png = await qrPng(checkinQrText(site, token));
    const result = await sendEmail(env, {
      to: email,
      subject,
      bodyHtml,
      bodyText,
      attachments: [
        { filename: `qr-inscricao-${reg.registration_number}.png`, contentBase64: toBase64(png), contentId: QR_CONTENT_ID },
      ],
    });
    await registrarResultado(env.DB, reg.id, result.sent ? null : result.error ?? "falhou");
    if (!result.sent) console.warn(`E-mail de confirmação da inscrição ${registrationId} falhou (${result.error}).`);
    return result.sent ? "enviado" : "falhou";
  } catch (error) {
    console.error(`E-mail de confirmação da inscrição ${registrationId} falhou:`, error);
    try {
      await registrarResultado(env.DB, registrationId, "erro_interno");
    } catch {
      // banco fora: nada a registrar
    }
    return "falhou";
  }
}

/**
 * Marca a tentativa ANTES de enviar. É o UPDATE condicional que impede dois
 * reenvios automáticos simultâneos (ou dois cliques no admin) de mandarem o
 * mesmo e-mail duas vezes.
 *
 * Sem a 047 (colunas ausentes), o envio "novo" segue mesmo assim, sem
 * registro; reenvio automático e do admin não têm como funcionar e param.
 */
async function registrarTentativa(
  DB: D1Database,
  id: string,
  modo: ModoDeEnvio,
  motivo: MotivoDaConfirmacao
): Promise<"ok" | "aguarde" | "nada_a_fazer"> {
  const agora = Date.now();
  try {
    if (modo === "novo") {
      await DB.prepare(
        `UPDATE registrations
            SET confirmation_email_attempts = 1, confirmation_email_sent_at = NULL,
                confirmation_email_last_attempt_at = ?2, confirmation_email_error = NULL,
                confirmation_email_reason = ?3
          WHERE id = ?1`
      )
        .bind(id, agora, motivo)
        .run();
      return "ok";
    }
    if (modo === "automatico") {
      const r = await DB.prepare(
        `UPDATE registrations
            SET confirmation_email_attempts = confirmation_email_attempts + 1,
                confirmation_email_last_attempt_at = ?2
          WHERE id = ?1 AND status = 'PAID' AND confirmation_email_sent_at IS NULL
            AND confirmation_email_attempts BETWEEN 1 AND ?3
            AND (confirmation_email_last_attempt_at IS NULL OR confirmation_email_last_attempt_at <= ?4)`
      )
        .bind(id, agora, MAX_TENTATIVAS - 1, agora - ESPERA_ENTRE_TENTATIVAS_MS)
        .run();
      return r?.meta?.changes ? "ok" : "nada_a_fazer";
    }
    const r = await DB.prepare(
      `UPDATE registrations
          SET confirmation_email_attempts = confirmation_email_attempts + 1,
              confirmation_email_last_attempt_at = ?2,
              -- A tela mostra o resultado DESTA tentativa: um reenvio que
              -- falhar não pode continuar aparecendo como "enviado em".
              confirmation_email_sent_at = NULL
        WHERE id = ?1
          AND (confirmation_email_last_attempt_at IS NULL OR confirmation_email_last_attempt_at <= ?3)`
    )
      .bind(id, agora, agora - ESPERA_REENVIO_ADMIN_MS)
      .run();
    return r?.meta?.changes ? "ok" : "aguarde";
  } catch (error) {
    console.warn("E-mail de confirmação: sem as colunas da migration 047?", error);
    // O reenvio do admin segue sem registro, como o primeiro envio; só o
    // automático, que depende do registro para não repetir, para.
    return modo === "automatico" ? "nada_a_fazer" : "ok";
  }
}

async function registrarResultado(DB: D1Database, id: string, erro: string | null): Promise<void> {
  // Duas tentativas: se o "enviado" não ficar gravado, o reenvio automático
  // mandaria de novo um e-mail que já chegou.
  for (let tentativa = 0; tentativa < 2; tentativa += 1) {
    if (await gravarResultado(DB, id, erro)) return;
  }
}

async function gravarResultado(DB: D1Database, id: string, erro: string | null): Promise<boolean> {
  try {
    if (erro === null) {
      await DB.prepare(
        "UPDATE registrations SET confirmation_email_sent_at = ?2, confirmation_email_error = NULL WHERE id = ?1"
      )
        .bind(id, Date.now())
        .run();
    } else {
      // MAX(…, 1): se o registro da tentativa falhou antes do envio, a falha
      // ainda precisa entrar no reenvio automático (que procura tentativas >= 1).
      await DB.prepare(
        `UPDATE registrations
            SET confirmation_email_error = ?2,
                confirmation_email_attempts = MAX(confirmation_email_attempts, 1),
                confirmation_email_last_attempt_at = COALESCE(confirmation_email_last_attempt_at, ?3)
          WHERE id = ?1`
      )
        .bind(id, erro.slice(0, 80), Date.now())
        .run();
    }
    return true;
  } catch (error) {
    console.warn("E-mail de confirmação: resultado não registrado (migration 047?)", error);
    return false;
  }
}

/**
 * Reenvio automático: procura inscrições pagas cujo e-mail falhou e tenta de
 * novo, poucas por vez. Roda em segundo plano a cada aviso da Woovi e quando o
 * admin abre a lista de inscritos, então ninguém precisa lembrar de chamar.
 * Nunca lança.
 */
export async function reenviarEmailsQueFalharam(env: RegistrationEmailEnv, limite = 5): Promise<number> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT id FROM registrations
        WHERE status = 'PAID' AND confirmation_email_sent_at IS NULL
          AND confirmation_email_attempts BETWEEN 1 AND ?1
          AND (confirmation_email_last_attempt_at IS NULL OR confirmation_email_last_attempt_at <= ?2)
          AND email IS NOT NULL AND email != ''
        ORDER BY confirmation_email_last_attempt_at
        LIMIT ?3`
    )
      .bind(MAX_TENTATIVAS - 1, Date.now() - ESPERA_ENTRE_TENTATIVAS_MS, limite)
      .all<{ id: string }>();

    let enviados = 0;
    for (const row of results ?? []) {
      if ((await enviarEmailDeInscricaoConfirmada(env, row.id, "pagamento", "automatico")) === "enviado") {
        enviados += 1;
      }
    }
    return enviados;
  } catch (error) {
    console.warn("Reenvio automático de e-mails não rodou (migration 047?):", error);
    return 0;
  }
}

/** O `context` das Pages Functions, só no que importa aqui. */
export interface BackgroundContext {
  waitUntil?: (promise: Promise<unknown>) => void;
}

/**
 * Manda sem segurar a resposta: o e-mail (QR, compressão, Resend) não deve
 * atrasar o retorno à Woovi nem a tela de quem consulta o status. Sem
 * `waitUntil` (testes, chamadas internas), espera normalmente.
 */
export async function enviarEmailDeInscricaoConfirmadaEmSegundoPlano(
  ctx: BackgroundContext | undefined,
  env: RegistrationEmailEnv,
  registrationId: string,
  motivo: MotivoDaConfirmacao = "pagamento"
): Promise<void> {
  await emSegundoPlano(ctx, enviarEmailDeInscricaoConfirmada(env, registrationId, motivo));
}

/** Põe uma promessa no `waitUntil` quando há; senão, espera por ela. */
export async function emSegundoPlano(ctx: BackgroundContext | undefined, trabalho: Promise<unknown>): Promise<void> {
  if (ctx?.waitUntil) {
    ctx.waitUntil(trabalho);
    return;
  }
  await trabalho;
}

async function readWalk(DB: D1Database, year: number, walk: Walk): Promise<WalkRow | null> {
  try {
    return await DB.prepare(
      `SELECT edition_label, details, event_date, arrival_date, schedule_arrival, schedule_walk
         FROM walk_settings WHERE event_year = ?1 AND walk = ?2`
    )
      .bind(year, walk)
      .first<WalkRow>();
  } catch {
    return null; // sem a 045: e-mail sai sem data e sem horário
  }
}

async function readOwnerName(DB: D1Database, userId: string): Promise<string | null> {
  const row = await DB.prepare("SELECT name FROM users WHERE id = ?1").bind(userId).first<{ name: string | null }>();
  return row?.name?.trim() || null;
}

function cap(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
