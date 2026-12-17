/// <reference types="@cloudflare/workers-types" />
import {
  AdminAuthEnv,
  authorizeAdminRequest,
  authorizeSuperAdminRequest,
  getAdminDefaults,
} from "../../_utils/adminAuth";
import { badRequest, conflict, json, serverError } from "../../_utils/responses";
import { EventWalkEnv, getCurrentEdition, isWalk, walkLabel } from "../../_utils/eventYear";
import { RegistrationWindowEnv, getRegistrationWindow } from "../../_utils/registrationWindow";
import { CapacityEnv, getCapacityLimits } from "../../_utils/capacity";
import { CheckoutEnv, registrationPriceCents } from "../../_utils/checkout";
import { parseRegistrationCostCents } from "../../_utils/payment";
import {
  DEFAULT_PAYMENT_DEADLINE_HOURS,
  GENERAL_KEYS,
  GENERAL_SETTINGS,
  WalkSettingsRow,
  applyRegistrationSettings,
  clearSettingsCache,
  getPaymentDeadlineHours,
  isReadyToBeCurrent,
  originalEnv,
  readStoredSettings,
  saveCurrentEdition,
  saveGeneralSettings,
  saveWalkSettings,
  validateGeneralSettings,
  validateWalkSettings,
} from "../../_utils/registrationSettings";

type Env = AdminAuthEnv & EventWalkEnv & RegistrationWindowEnv & CapacityEnv & CheckoutEnv;

/** A env de cada ajuste geral, como veio da Cloudflare (o padrão da tela). */
function generalDefaults(originals: Record<string, unknown>) {
  const out: Record<string, string | null> = {};
  for (const key of GENERAL_KEYS) {
    const raw = originals[GENERAL_SETTINGS[key]];
    out[key] = typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
  }
  // O prazo do PIX não tinha env: o padrão é o do código.
  out.payment_deadline_hours ??= String(DEFAULT_PAYMENT_DEADLINE_HOURS);
  // PHOTO_PRICE é em reais; a tela trabalha em centavos.
  const photo = parseRegistrationCostCents(out.photo_price_cents ?? undefined);
  out.photo_price_cents = photo === null ? null : String(photo);
  return out;
}

/**
 * `/admin/caminhadas`: datas, valores e vagas de cada caminhada, e qual delas
 * está em andamento (migration 045).
 *
 * ⚠️ **Ler é de qualquer admin; salvar é só do admin geral** — mesma regra do
 * `/admin/sistema`. Mexer no valor ou na data da inscrição tem o tamanho de
 * abrir e fechar as inscrições.
 */

function toView(row: WalkSettingsRow) {
  return {
    year: row.event_year,
    walk: row.walk,
    editionLabel: row.edition_label,
    eventDate: row.event_date,
    arrivalDate: row.arrival_date,
    details: row.details,
    scheduleArrival: row.schedule_arrival,
    scheduleWalk: row.schedule_walk,
    scheduleRoute: row.schedule_route,
    scheduleClosing: row.schedule_closing,
    cardName: row.card_name,
    cardTagline: row.card_tagline,
    cardDescription: row.card_description,
    cardMotto: row.card_motto,
    opensAt: row.registration_open_at,
    closesAt: row.registration_close_at,
    costCents: row.registration_cost_cents,
    monasteryCostCents: row.registration_cost_monastery_cents,
    maxRegistrations: row.max_registrations,
    maxRegistrationsSleep: row.max_registrations_sleep,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
  };
}

function intOrNull(raw: unknown): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : null;
}

async function countTaken(env: Env, year: number, walk: string): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS total FROM registrations
      WHERE event_year = ?1 AND walk = ?2 AND is_staff = 0 AND status IN ('PAID','PENDING')`
  )
    .bind(year, walk)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

async function buildState(env: Env, adminEmail: string) {
  // Lido direto do banco (sem o cache do middleware): é a tela de quem acabou
  // de salvar, e ela precisa mostrar o que está gravado.
  let stored: Awaited<ReturnType<typeof readStoredSettings>> | null = null;
  let tableMissing = false;
  try {
    stored = await readStoredSettings(env.DB);
  } catch (error) {
    console.warn("walk_settings ilegível (migration 045 aplicada?):", error);
    tableMissing = true;
  }

  const originals = originalEnv(env);
  const edition = getCurrentEdition(env);
  const window = getRegistrationWindow(env);
  const limits = getCapacityLimits(env);
  const taken = await countTaken(env, edition.year, edition.walk).catch(() => null);

  return {
    tableMissing,
    // Só o admin geral (ADMIN_DEFAULT_EMAIL) salva. A tela usa isto para abrir
    // os campos; quem garante é o authorizeSuperAdminRequest do POST.
    canEdit: adminEmail.trim().toLowerCase() === getAdminDefaults(env).email,
    paymentDeadlineHours: getPaymentDeadlineHours(env),
    general: stored?.general ?? {},
    generalDefaults: generalDefaults(originals),
    current: {
      year: edition.year,
      walk: edition.walk,
      label: walkLabel(edition.walk),
      source: stored?.current ? "admin" : "env",
    },
    // O que vale agora para a caminhada em andamento (banco por cima das envs).
    effective: {
      opensAt: window.opensAt,
      closesAt: window.closesAt,
      isOpen: window.isOpen,
      isClosed: window.isClosed,
      isForced: window.isForced,
      priceCents: registrationPriceCents(env, false),
      monasteryPriceCents: registrationPriceCents(env, true),
      maxRegistrations: limits.maxRegistrationsNonStaff,
      maxRegistrationsSleep: limits.maxRegistrationsSleep,
      taken,
      configuredHere: Boolean(
        stored?.walks.some(r => r.event_year === edition.year && r.walk === edition.walk)
      ),
    },
    // As envs, para a tela sugerir os números de hoje ao configurar a 1ª vez.
    envDefaults: {
      year: Number(originals.EVENT_YEAR) || null,
      walk: isWalk(String(originals.EVENT_WALK ?? "").trim().toLowerCase())
        ? String(originals.EVENT_WALK).trim().toLowerCase()
        : null,
      opensAt: (originals.REGISTRATION_OPEN_AT as string | undefined) ?? null,
      closesAt: (originals.REGISTRATION_CLOSE_AT as string | undefined) ?? null,
      costCents: parseRegistrationCostCents(originals.REGISTRATION_COST),
      monasteryCostCents: parseRegistrationCostCents(originals.REGISTRATION_COST_MONASTERY),
      maxRegistrations: intOrNull(originals.MAX_REGISTRATIONS),
      maxRegistrationsSleep: intOrNull(originals.MAX_REGISTRATIONS_SLEEP),
    },
    walks: (stored?.walks ?? []).map(toView),
  };
}

export const onRequestGet: PagesFunction<Env> = async context => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;
  try {
    return json(200, await buildState(context.env, auth.sub));
  } catch (error) {
    console.error("GET /api/admin/registration-settings falhou:", error);
    return serverError();
  }
};

export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeSuperAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: Record<string, unknown> = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  try {
    if (body.action === "saveWalk") {
      const result = validateWalkSettings(body);
      if (!result.ok) return badRequest(result.error);
      // A caminhada escolhida aqui como "em andamento" não pode perder datas
      // de inscrição nem vagas: sem elas a inscrição fecha em silêncio.
      const stored = await readStoredSettings(context.env.DB);
      const input = result.value;
      const isAdminCurrent =
        stored.current?.year === input.year && stored.current?.walk === input.walk;
      if (
        isAdminCurrent &&
        !isReadyToBeCurrent({
          registration_open_at: input.opensAt,
          registration_close_at: input.closesAt,
          max_registrations: input.maxRegistrations,
          max_registrations_sleep: input.maxRegistrationsSleep,
        } as WalkSettingsRow)
      ) {
        return conflict("current_walk_incomplete");
      }
      await saveWalkSettings(context.env.DB, input, auth.sub);
    } else if (body.action === "saveGeneral") {
      const result = validateGeneralSettings(body);
      if (!result.ok) return badRequest(result.error);
      await saveGeneralSettings(context.env.DB, result.value, auth.sub);
    } else if (body.action === "setCurrent") {
      const year = typeof body.year === "number" ? body.year : NaN;
      if (!Number.isInteger(year) || year < 2020 || year > 2100) return badRequest("invalid_year");
      if (!isWalk(body.walk)) return badRequest("invalid_walk");
      // Só vira "em andamento" a caminhada com datas de inscrição e vagas:
      // senão valeriam as das envs, que são de outra caminhada.
      const stored = await readStoredSettings(context.env.DB);
      const row = stored.walks.find(r => r.event_year === year && r.walk === body.walk);
      if (!isReadyToBeCurrent(row)) return conflict("walk_not_configured");
      await saveCurrentEdition(context.env.DB, { year, walk: body.walk }, auth.sub);
    } else {
      return badRequest("invalid_action");
    }

    // Esta instância passa a valer na hora; as outras, em até 15s.
    clearSettingsCache();
    await applyRegistrationSettings(context.env);
    return json(200, await buildState(context.env, auth.sub));
  } catch (error) {
    console.error("POST /api/admin/registration-settings falhou:", error);
    const message = String((error as Error)?.message ?? "");
    if (/no such table/i.test(message)) return serverError("migration_045_missing");
    return serverError();
  }
};
