/// <reference types="@cloudflare/workers-types" />
import { AdminAuthEnv, authorizeSuperAdminRequest } from "../../_utils/adminAuth";
import { EventWalkEnv, getCurrentEdition } from "../../_utils/eventYear";
import { CapacityEnv, getCapacityLimits } from "../../_utils/capacity";
import { countActive, countActiveSleepNonStaff, countActiveStaff } from "../../_utils/registrations";
import { ensureEditionCheckinTokens, newCheckinToken } from "../../_utils/checkin";
import { nextSequenceNumber } from "../../_utils/registrationNumber";
import { isValidEmail } from "../../_utils/validation";
import {
  RegistrationEmailEnv,
  enviarEmailDeInscricaoConfirmadaEmSegundoPlano,
} from "../../_utils/registrationEmail";

type Env = AdminAuthEnv & EventWalkEnv & CapacityEnv & RegistrationEmailEnv & { DB: D1Database };

const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const MIN_NAME_LENGTH = 3;
const MAX_NAME_LENGTH = 120;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

/**
 * Cortesias com QR, criadas pelo admin geral (pedido de 18/12/2026).
 *
 * Só o admin geral (ADMIN_DEFAULT_EMAIL): vaga gratuita é dinheiro que não
 * entra, e a regra dele de 17/12 é que o que mexe em vaga e valor fica só com
 * ele. A tela é /admin/cortesias.
 *
 * - "equipe": entra no balde do staff (não ocupa vaga de peregrino), número S-.
 * - peregrino: ocupa vaga de peregrino, número C-. A lotação NÃO bloqueia —
 *   como na inscrição manual, quem dá cortesia sabe o que está fazendo —, mas
 *   a resposta devolve a contagem para ele ver se passou do teto.
 *
 * A inscrição nasce PAGA, com o QR pronto. Com e-mail, a pessoa recebe o mesmo
 * e-mail com o QR que quem paga por PIX; sem e-mail, o admin baixa o QR na tela
 * e manda como quiser.
 *
 * GET devolve as cortesias e a equipe da caminhada em andamento (inclusive a
 * que se inscreveu pelo login), com o token do QR, para a tela mostrar e baixar de novo.
 */

interface CortesiaRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  registration_number: string | null;
  is_staff: number;
  sleep_at_monastery: number;
  checkin_token: string | null;
  checked_in_at: string | null;
  confirmation_email_sent_at: number | null;
  confirmation_email_error: string | null;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const auth = await authorizeSuperAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  const edition = getCurrentEdition(context.env);
  await ensureEditionCheckinTokens(context.env.DB, edition);
  const listar = (emailCols: string) =>
    context.env.DB.prepare(
      `SELECT id, name, email, phone, registration_number, is_staff, sleep_at_monastery,
              checkin_token, checked_in_at, ${emailCols}
         FROM registrations
        WHERE payment_provider = 'cortesia' AND status = 'PAID'
          AND event_year = ?1 AND walk = ?2
        ORDER BY created_at DESC`
    )
      .bind(edition.year, edition.walk)
      .all<CortesiaRow>();
  let results: CortesiaRow[] | undefined;
  try {
    results = (await listar("confirmation_email_sent_at, confirmation_email_error")).results;
  } catch (error) {
    // Sem a migration 047, a lista sai sem a situação do e-mail.
    if (!/no such column/i.test(String(error))) throw error;
    results = (await listar("NULL AS confirmation_email_sent_at, NULL AS confirmation_email_error")).results;
  }

  return json({ edition, cortesias: results ?? [] });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const auth = await authorizeSuperAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { name?: unknown; email?: unknown; phone?: unknown; equipe?: unknown; sleepAtMonastery?: unknown };
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < MIN_NAME_LENGTH || name.length > MAX_NAME_LENGTH) {
    return json({ error: "invalid_name" }, 400);
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email && !isValidEmail(email)) return json({ error: "invalid_email" }, 400);
  const phone = typeof body.phone === "string" ? body.phone.replace(/\D/g, "") : "";
  if (phone && (phone.length < 10 || phone.length > 13)) return json({ error: "invalid_phone" }, 400);
  const equipe = body.equipe === true;
  const sleep = body.sleepAtMonastery === true ? 1 : 0;

  const edition = getCurrentEdition(context.env);
  const id = crypto.randomUUID();
  const token = newCheckinToken();
  const nowIso = new Date().toISOString();

  let registrationNumber = "";
  // O número é único (índice da migration 043): duas cortesias no mesmo
  // instante podem calcular o mesmo; a segunda tenta o seguinte.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    registrationNumber = await nextSequenceNumber(context.env.DB, equipe ? "S-" : "C-", edition.year, edition.walk);
    try {
      await context.env.DB.prepare(
        `INSERT INTO registrations (
           id, email, name, status, payment_provider, payment_ref, sleep_at_monastery,
           phone, cep, address, number, city, state, is_staff, registration_number,
           event_year, walk, checkin_token, created_at, paid_at
         ) VALUES (?1, ?2, ?3, 'PAID', 'cortesia', NULL, ?4, ?5, '', '', '', '', '', ?6, ?7,
           ?8, ?9, ?10, datetime('now'), ?11)`
      )
        .bind(id, email, name, sleep, phone, equipe ? 1 : 0, registrationNumber, edition.year, edition.walk, token, nowIso)
        .run();
      break;
    } catch (error) {
      const message = String((error as { message?: unknown })?.message ?? error);
      if (attempt < 2 && /UNIQUE/i.test(message) && /registration_number/i.test(message)) continue;
      console.error("Cortesia não criada:", error);
      return json({ error: "create_failed" }, 500);
    }
  }

  if (email) await enviarEmailDeInscricaoConfirmadaEmSegundoPlano(context, context.env, id);

  // Aviso, não bloqueio: o mesmo e-mail pode ser de quem inscreveu dependentes
  // (todos levam o e-mail do titular). O admin decide se era duplicada.
  const sameEmail = email
    ? await context.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM registrations
          WHERE lower(email) = ?1 AND id != ?2 AND status IN ('PENDING','PAID')
            AND event_year = ?3 AND walk = ?4`
      )
        .bind(email, id, edition.year, edition.walk)
        .first<{ n: number }>()
    : null;

  const limits = getCapacityLimits(context.env);
  const [total, staff, sleepers] = await Promise.all([
    countActive(context.env.DB, edition),
    countActiveStaff(context.env.DB, edition),
    countActiveSleepNonStaff(context.env.DB, edition),
  ]);

  return json(
    {
      id,
      name,
      registrationNumber,
      checkinToken: token,
      equipe,
      emailQueued: Boolean(email),
      sameEmailActive: sameEmail?.n ?? 0,
      capacity: {
        pilgrims: total - staff,
        pilgrimLimit: limits.maxRegistrationsNonStaff,
        staff,
        staffLimit: limits.maxRegistrationsStaff,
        sleepers,
        sleepLimit: limits.maxRegistrationsSleep,
      },
    },
    201
  );
};
