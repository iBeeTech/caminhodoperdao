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
 * manda de novo. Não precisou de coluna nova para isso.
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
}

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
}

/** "pagamento" (PIX confirmado) ou "transferencia" (recebeu a vaga de alguém). */
export type MotivoDaConfirmacao = "pagamento" | "transferencia";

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
      : dependente
        ? `Recebemos o PIX, e a inscrição de ${nome}, que você fez pela sua conta, está confirmada.`
        : "Recebemos o seu PIX, e a sua inscrição está confirmada.";
  const pernoite = data.arrivalDate && ISO_DAY.test(data.arrivalDate)
    ? `Pernoite no mosteiro: chegada em ${dataPorExtenso(data.arrivalDate)}.`
    : null;
  const deQuem = dependente ? `o QR de ${nome}` : "o seu QR";
  const meuQr = `${data.siteUrl}/meu-qr`;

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
      <p>Tire um print ou guarde este e-mail: no local o sinal de celular pode ser fraco.
      ${escaparHtml(cap(deQuem))} também fica no site, em Meu Caminho: toque na sua foto (ou inicial),
      no alto da tela, e em "Ver meu QR Code".</p>
      <p>O QR é pessoal. Não repasse: quem tiver a imagem faz o credenciamento no lugar de ${escaparHtml(nome)}.
      Se a vaga for transferida, este QR deixa de valer e quem recebe ganha um novo.</p>
      <p><a href="${meuQr}">Abrir meu QR Code no site</a></p>
    `;

  const bodyText = [
    saudacao,
    "",
    abertura,
    "",
    ...fatos.map((fato) => `- ${fato}`),
    "",
    "Mostre o QR code (imagem anexa a este e-mail) no credenciamento, no dia da caminhada.",
    `Tire um print ou guarde este e-mail: no local o sinal de celular pode ser fraco. ${cap(deQuem)} também fica no site, em Meu Caminho: toque na sua foto (ou inicial), no alto da tela, e em "Ver meu QR Code".`,
    "",
    `O QR é pessoal. Não repasse: quem tiver a imagem faz o credenciamento no lugar de ${nome}. Se a vaga for transferida, este QR deixa de valer e quem recebe ganha um novo.`,
    "",
    meuQr,
  ].join("\n");

  return { subject, bodyHtml, bodyText };
}

/**
 * Monta e manda o e-mail da inscrição que acabou de ser paga. Nunca lança.
 * Devolve se o Resend aceitou, para log e teste.
 */
export async function enviarEmailDeInscricaoConfirmada(
  env: RegistrationEmailEnv,
  registrationId: string,
  motivo: MotivoDaConfirmacao = "pagamento"
): Promise<boolean> {
  try {
    const reg = await env.DB.prepare(
      `SELECT id, name, email, status, registration_number, event_year, walk, sleep_at_monastery,
              dependent_id, registered_by_user_id
         FROM registrations WHERE id = ?1`
    )
      .bind(registrationId)
      .first<RegistrationRow>();

    const email = reg?.email?.trim();
    if (!reg || reg.status !== "PAID" || !reg.registration_number || !email) {
      console.warn(`E-mail de confirmação não enviado: inscrição ${registrationId} sem e-mail ou não paga.`);
      return false;
    }

    const token = await ensureCheckinToken(env.DB, reg.id);
    if (!token) {
      console.warn(`E-mail de confirmação não enviado: inscrição ${registrationId} sem token de QR.`);
      return false;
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
      motivo,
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
    if (!result.sent) console.warn(`E-mail de confirmação da inscrição ${registrationId} falhou (${result.error}).`);
    return result.sent;
  } catch (error) {
    console.error(`E-mail de confirmação da inscrição ${registrationId} falhou:`, error);
    return false;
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
  const envio = enviarEmailDeInscricaoConfirmada(env, registrationId, motivo);
  if (ctx?.waitUntil) {
    ctx.waitUntil(envio);
    return;
  }
  await envio;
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
