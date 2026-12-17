/// <reference types="@cloudflare/workers-types" />
import { Edition, Walk, isWalk } from "./eventYear";
import { setWalkDays } from "./walkDay";

/**
 * Inscrições configuradas pelo `/admin/caminhadas` (migration 045).
 *
 * ## Por que sobrepor a env, e não reescrever quem lê
 *
 * Tudo o que decide a inscrição já lê o `env`: `getRegistrationWindow`,
 * `getCapacityLimits`, `getCurrentEdition`, `registrationPriceCents`… são mais
 * de 20 arquivos. Em vez de trocar cada um por uma leitura assíncrona do banco,
 * o `functions/api/_middleware.ts` lê a configuração UMA vez por requisição e a
 * escreve por cima das mesmas chaves do `env`. Quem lê continua lendo igual, e
 * as envs viram o PADRÃO: sem nada no banco, o site faz exatamente o de antes.
 *
 * ⚠️ O objeto `env` é o mesmo para todas as requisições da instância. Por isso
 * os valores ORIGINAIS são fotografados na primeira vez (`ORIGINALS`) e cada
 * requisição reaplica "banco ou original" em todas as chaves — tirar um valor
 * do banco volta ao da env, em vez de deixar o último sobreposto preso.
 *
 * ⚠️ Falha de leitura (tabela ainda não criada, banco fora) cai nas envs. É a
 * mesma escolha do `enrollmentGate`: travar o site inteiro por uma configuração
 * ilegível seria pior do que seguir com o padrão.
 *
 * ## Edição em andamento
 *
 * `app_settings.current_event_year/current_walk` substituem EVENT_YEAR e
 * EVENT_WALK. Quando a edição escolhida aqui NÃO é a das envs, as envs de
 * datas, vagas e valor deixam de valer para ela (seriam as da outra
 * caminhada). Por isso só se troca a edição em andamento para uma que já tem
 * linha completa em `walk_settings` — a rota do admin confere.
 */

export const OVERLAY_KEYS = [
  "EVENT_YEAR",
  "EVENT_WALK",
  "REGISTRATION_OPEN_AT",
  "REGISTRATION_CLOSE_AT",
  "REGISTRATION_COST",
  "REGISTRATION_COST_MONASTERY",
  "MAX_REGISTRATIONS",
  "MAX_REGISTRATIONS_SLEEP",
  // Ajustes gerais (app_settings), iguais para todas as caminhadas.
  "MAX_REGISTRATIONS_STAFF",
  "PAYMENT_DEADLINE_HOURS",
  "PHOTO_PRICE",
  "PHOTO_DOWNLOAD_DAYS",
  "PHOTO_SALE_UNTIL",
] as const;

export type OverlayKey = (typeof OVERLAY_KEYS)[number];
export type Overlay = Partial<Record<OverlayKey, string>>;

/** Prazo do PIX da inscrição, em horas, quando nada diz outra coisa. */
export const DEFAULT_PAYMENT_DEADLINE_HOURS = 24;
const MAX_PAYMENT_DEADLINE_HOURS = 168;

/**
 * Prazo do PIX da inscrição, em horas: vale para a validade da cobrança na
 * Woovi E para o cancelamento da inscrição pendente (`expirePending`). Os dois
 * têm de andar juntos: cancelar antes de o PIX vencer deixaria alguém pagar
 * uma inscrição já cancelada.
 */
export function getPaymentDeadlineHours(env: object): number {
  const value = (env as { PAYMENT_DEADLINE_HOURS?: unknown } | null)?.PAYMENT_DEADLINE_HOURS;
  const raw = typeof value === "string" ? Number(value.trim()) : NaN;
  return Number.isInteger(raw) && raw >= 1 && raw <= MAX_PAYMENT_DEADLINE_HOURS
    ? raw
    : DEFAULT_PAYMENT_DEADLINE_HOURS;
}

/**
 * Ajustes gerais editáveis no admin: chave em `app_settings` → env que ela
 * substitui. Segredos (Woovi, Resend, chaves) NUNCA entram aqui.
 */
export const GENERAL_SETTINGS = {
  payment_deadline_hours: "PAYMENT_DEADLINE_HOURS",
  max_registrations_staff: "MAX_REGISTRATIONS_STAFF",
  photo_price_cents: "PHOTO_PRICE",
  photo_download_days: "PHOTO_DOWNLOAD_DAYS",
  photo_sale_until: "PHOTO_SALE_UNTIL",
} as const;

export type GeneralKey = keyof typeof GENERAL_SETTINGS;
export const GENERAL_KEYS = Object.keys(GENERAL_SETTINGS) as GeneralKey[];

export interface WalkSettingsRow {
  event_year: number;
  walk: Walk;
  edition_label: string | null;
  /** 'AAAA-MM-DD', o dia do Caminho. */
  event_date: string | null;
  /** 'AAAA-MM-DD', chegada/pernoite na véspera, quando houver. */
  arrival_date: string | null;
  /** Linhas separadas por "\n". */
  details: string | null;
  schedule_arrival: string | null;
  schedule_walk: string | null;
  schedule_route: string | null;
  schedule_closing: string | null;
  card_name: string | null;
  card_tagline: string | null;
  card_description: string | null;
  card_motto: string | null;
  registration_open_at: string | null;
  registration_close_at: string | null;
  registration_cost_cents: number | null;
  registration_cost_monastery_cents: number | null;
  max_registrations: number | null;
  max_registrations_sleep: number | null;
  updated_at: number;
  updated_by: string | null;
}

export interface StoredSettings {
  /** Edição em andamento escolhida no admin, ou null (valem as envs). */
  current: Edition | null;
  walks: WalkSettingsRow[];
  /** Ajustes gerais gravados (só as chaves de GENERAL_SETTINGS). */
  general?: Partial<Record<GeneralKey, string>>;
}

const WALK_COLUMNS = `event_year, walk, edition_label, event_date, arrival_date, details,
  schedule_arrival, schedule_walk, schedule_route, schedule_closing, card_name, card_tagline,
  card_description, card_motto, registration_open_at, registration_close_at,
  registration_cost_cents, registration_cost_monastery_cents, max_registrations,
  max_registrations_sleep, updated_at, updated_by`;

export async function readStoredSettings(DB: D1Database): Promise<StoredSettings> {
  const [walks, app] = await Promise.all([
    DB.prepare(`SELECT ${WALK_COLUMNS} FROM walk_settings ORDER BY event_year, walk`).all<WalkSettingsRow>(),
    DB.prepare(`SELECT key, value FROM app_settings`).all<{ key: string; value: string }>(),
  ]);

  const map = new Map((app.results ?? []).map(row => [row.key, row.value]));
  const year = Number(map.get("current_event_year"));
  const walk = map.get("current_walk");
  const current = Number.isInteger(year) && isWalk(walk) ? { year, walk } : null;

  const general: Partial<Record<GeneralKey, string>> = {};
  for (const key of GENERAL_KEYS) {
    const value = map.get(key);
    if (value !== undefined && value !== "") general[key] = value;
  }

  return { current, walks: (walks.results ?? []).filter(row => isWalk(row.walk)), general };
}

/** 12345 → "123.45" (o formato em reais que `parseRegistrationCostCents` lê). */
export function centsToReais(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** Edição que as envs descrevem, sem passar por getEventYear (sem fallback). */
function envEdition(env: Record<string, unknown>): { year: string; walk: string } {
  return {
    year: String(env.EVENT_YEAR ?? "").trim(),
    walk: String(env.EVENT_WALK ?? "").trim().toLowerCase(),
  };
}

/**
 * O que vai por cima das envs nesta requisição.
 *
 * `originals` são as envs como vieram da Cloudflare (nunca as já sobrepostas).
 */
export function buildOverlay(stored: StoredSettings, originals: Record<string, unknown>): Overlay {
  const overlay: Overlay = {};
  const fromEnv = envEdition(originals);

  for (const key of GENERAL_KEYS) {
    const value = stored.general?.[key];
    if (value === undefined) continue;
    // Preço da foto é gravado em centavos; a env PHOTO_PRICE é em reais.
    overlay[GENERAL_SETTINGS[key]] = key === "photo_price_cents" ? centsToReais(Number(value)) : value;
  }

  const edition =
    stored.current ??
    (isWalk(fromEnv.walk) && /^\d{4}$/.test(fromEnv.year)
      ? { year: Number(fromEnv.year), walk: fromEnv.walk }
      : null);

  if (stored.current) {
    overlay.EVENT_YEAR = String(stored.current.year);
    overlay.EVENT_WALK = stored.current.walk;
  }
  if (!edition) return overlay;

  const row = stored.walks.find(r => r.event_year === edition.year && r.walk === edition.walk);

  // Edição escolhida no admin e diferente da das envs: as datas e vagas das
  // envs são de OUTRA caminhada e não podem valer para ela. O que faltar na
  // linha fecha a inscrição em vez de herdar números errados. (A rota do admin
  // só deixa trocar para uma edição configurada; isto cobre linha editada à mão.)
  const differsFromEnv =
    stored.current !== null &&
    (String(stored.current.year) !== fromEnv.year || stored.current.walk !== fromEnv.walk);

  if (row?.registration_open_at && row.registration_close_at) {
    overlay.REGISTRATION_OPEN_AT = row.registration_open_at;
    overlay.REGISTRATION_CLOSE_AT = row.registration_close_at;
  } else if (differsFromEnv) {
    console.error(`edição ${edition.year}/${edition.walk} sem datas de inscrição — fechada.`);
    overlay.REGISTRATION_CLOSE_AT = "1970-01-01T00:00:00Z";
  }

  if (row?.max_registrations != null) overlay.MAX_REGISTRATIONS = String(row.max_registrations);
  else if (differsFromEnv) overlay.MAX_REGISTRATIONS = "0";

  if (row?.max_registrations_sleep != null) {
    overlay.MAX_REGISTRATIONS_SLEEP = String(row.max_registrations_sleep);
  } else if (differsFromEnv) {
    overlay.MAX_REGISTRATIONS_SLEEP = "0";
  }

  // Valor: sem número na tela, vale a secret REGISTRATION_COST (é o mesmo
  // preço de sempre, de qualquer caminhada, até alguém digitar outro).
  if (row?.registration_cost_cents != null) {
    overlay.REGISTRATION_COST = centsToReais(row.registration_cost_cents);
    overlay.REGISTRATION_COST_MONASTERY = centsToReais(
      row.registration_cost_monastery_cents ?? row.registration_cost_cents
    );
  } else if (row?.registration_cost_monastery_cents != null) {
    overlay.REGISTRATION_COST_MONASTERY = centsToReais(row.registration_cost_monastery_cents);
  }
  return overlay;
}

// ── Aplicação no env ──────────────────────────────────────────────────────

const ORIGINALS = new WeakMap<object, Record<string, unknown>>();

/** As envs como vieram, antes de qualquer sobreposição. */
export function originalEnv(env: object): Record<string, unknown> {
  let snapshot = ORIGINALS.get(env);
  if (!snapshot) {
    snapshot = {};
    const source = env as Record<string, unknown>;
    for (const key of OVERLAY_KEYS) snapshot[key] = source[key];
    ORIGINALS.set(env, snapshot);
  }
  return snapshot;
}

/**
 * ⚠️ Escreve no `env` COMPARTILHADO. Só muda alguma coisa quando o banco muda
 * (o admin salvou): no resto do tempo cada requisição reescreve os mesmos
 * valores, e aqui nem isso — só se escreve a chave que mudou. A janela em que
 * uma requisição já em andamento vê o valor novo no meio do caminho é a do
 * salvar; por isso a tela pede para trocar a caminhada em andamento só depois
 * do evento (com as inscrições fechadas).
 */
export function applyOverlay(env: object, overlay: Overlay): void {
  const originals = originalEnv(env);
  const target = env as Record<string, unknown>;
  for (const key of OVERLAY_KEYS) {
    const value = overlay[key] ?? originals[key];
    if (target[key] === value) continue;
    if (value === undefined) delete target[key];
    else target[key] = value;
  }
}

/**
 * Cache curto por instância: uma consulta a cada 15s em vez de uma por
 * requisição. Salvar no admin limpa o cache desta instância; as outras pegam
 * a mudança em até 15s.
 */
const CACHE_TTL_MS = 15_000;
let cache: { at: number; stored: StoredSettings } | null = null;

export function clearSettingsCache(): void {
  cache = null;
}

async function cachedStoredSettings(DB: D1Database): Promise<StoredSettings | null> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.stored;
  try {
    const stored = await readStoredSettings(DB);
    cache = { at: now, stored };
    return stored;
  } catch (error) {
    // Tabela ainda não criada (045 não aplicada) ou banco fora: valem as envs.
    console.warn("configuração das inscrições ilegível — usando as envs:", error);
    return null;
  }
}

/** Lê o banco e sobrepõe no `env`. Nunca lança. */
export async function applyRegistrationSettings(env: { DB?: D1Database }): Promise<void> {
  try {
    if (!env?.DB) return;
    const stored = await cachedStoredSettings(env.DB);
    applyOverlay(env, stored ? buildOverlay(stored, originalEnv(env)) : {});
    // Dia de cada caminhada (prazo da transferência de vaga, walkDay.ts).
    setWalkDays(stored ? stored.walks : null);
  } catch (error) {
    console.error("falha ao aplicar a configuração das inscrições:", error);
  }
}

// ── Validação do que o admin manda ────────────────────────────────────────

export interface WalkSettingsInput {
  year: number;
  walk: Walk;
  editionLabel: string | null;
  eventDate: string | null;
  arrivalDate: string | null;
  details: string | null;
  scheduleArrival: string | null;
  scheduleWalk: string | null;
  scheduleRoute: string | null;
  scheduleClosing: string | null;
  cardName: string | null;
  cardTagline: string | null;
  cardDescription: string | null;
  cardMotto: string | null;
  opensAt: string | null;
  closesAt: string | null;
  costCents: number | null;
  monasteryCostCents: number | null;
  maxRegistrations: number | null;
  maxRegistrationsSleep: number | null;
}

const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CENTS = 100_000_00; // R$ 100.000: pega valor digitado em centavos por engano.
const MAX_SPOTS = 100_000;
const MAX_TEXT = 2000;
const MAX_LABEL = 20;
const MAX_NAME = 80;
const MAX_SHORT_TEXT = 300;

type Check<T> = { ok: true; value: T } | { ok: false };

/** Ausente, null ou "" = null. */
function optional<T>(raw: unknown, parse: (value: unknown) => T | null): Check<T | null> {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: null };
  const value = parse(raw);
  if (value === null) return { ok: false };
  // Texto só com espaços ou linhas em branco = campo vazio, não inválido.
  return { ok: true, value: (value as unknown) === "" ? null : value };
}

const intIn = (min: number, max: number) => (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;

const text = (max: number) => (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  // Linhas: normaliza \r\n, tira espaço das pontas e as linhas vazias.
  const clean = value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .join("\n");
  return clean.length <= max ? clean : null;
};

/** Uma linha só (nome): quebra de linha vira espaço. */
const oneLine = (max: number) => (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : null;
};

const isoDate = (value: unknown): string | null => {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
};

const isoInstant = (value: unknown): string | null =>
  typeof value === "string" && ISO_WITH_ZONE.test(value.trim()) && !Number.isNaN(Date.parse(value))
    ? value.trim()
    : null;

export function validateWalkSettings(
  body: Record<string, unknown>
): { ok: true; value: WalkSettingsInput } | { ok: false; error: string } {
  const year = intIn(2020, 2100)(body.year);
  if (year === null) return { ok: false, error: "invalid_year" };
  if (!isWalk(body.walk)) return { ok: false, error: "invalid_walk" };

  const fields = {
    editionLabel: [optional(body.editionLabel, text(MAX_LABEL)), "invalid_edition_label"],
    eventDate: [optional(body.eventDate, isoDate), "invalid_event_date"],
    arrivalDate: [optional(body.arrivalDate, isoDate), "invalid_arrival_date"],
    details: [optional(body.details, text(MAX_TEXT)), "invalid_details"],
    scheduleArrival: [optional(body.scheduleArrival, text(MAX_TEXT)), "invalid_schedule_arrival"],
    scheduleWalk: [optional(body.scheduleWalk, text(MAX_TEXT)), "invalid_schedule_walk"],
    scheduleRoute: [optional(body.scheduleRoute, text(MAX_TEXT)), "invalid_schedule_route"],
    scheduleClosing: [optional(body.scheduleClosing, text(MAX_SHORT_TEXT)), "invalid_schedule_closing"],
    cardName: [optional(body.cardName, oneLine(MAX_NAME)), "invalid_card_name"],
    cardTagline: [optional(body.cardTagline, text(MAX_SHORT_TEXT)), "invalid_card_tagline"],
    cardDescription: [optional(body.cardDescription, text(MAX_TEXT)), "invalid_card_description"],
    cardMotto: [optional(body.cardMotto, text(MAX_SHORT_TEXT)), "invalid_card_motto"],
    opensAt: [optional(body.opensAt, isoInstant), "invalid_opens_at"],
    closesAt: [optional(body.closesAt, isoInstant), "invalid_closes_at"],
    costCents: [optional(body.costCents, intIn(1, MAX_CENTS)), "invalid_cost"],
    monasteryCostCents: [optional(body.monasteryCostCents, intIn(1, MAX_CENTS)), "invalid_monastery_cost"],
    maxRegistrations: [optional(body.maxRegistrations, intIn(0, MAX_SPOTS)), "invalid_max_registrations"],
    maxRegistrationsSleep: [
      optional(body.maxRegistrationsSleep, intIn(0, MAX_SPOTS)),
      "invalid_max_registrations_sleep",
    ],
  } as const;

  const value: Record<string, unknown> = { year, walk: body.walk };
  for (const [key, [check, error]] of Object.entries(fields)) {
    if (!check.ok) return { ok: false, error };
    value[key] = check.value;
  }
  const input = value as unknown as WalkSettingsInput;

  if ((input.opensAt === null) !== (input.closesAt === null)) {
    return { ok: false, error: "registration_dates_incomplete" };
  }
  if (input.opensAt && input.closesAt && Date.parse(input.closesAt) <= Date.parse(input.opensAt)) {
    return { ok: false, error: "closes_before_opens" };
  }
  if (input.arrivalDate && input.eventDate && input.arrivalDate > input.eventDate) {
    return { ok: false, error: "arrival_after_event" };
  }
  return { ok: true, value: input };
}

/** Pode virar a caminhada em andamento? Precisa de datas de inscrição e vagas. */
export function isReadyToBeCurrent(row: WalkSettingsRow | undefined): boolean {
  return Boolean(
    row?.registration_open_at &&
      row.registration_close_at &&
      row.max_registrations !== null &&
      row.max_registrations_sleep !== null
  );
}

export async function saveWalkSettings(
  DB: D1Database,
  input: WalkSettingsInput,
  updatedBy: string
): Promise<void> {
  await DB.prepare(
    `INSERT INTO walk_settings (event_year, walk, edition_label, event_date, arrival_date, details,
       schedule_arrival, schedule_walk, schedule_route, schedule_closing, card_name, card_tagline,
       card_description, card_motto, registration_open_at, registration_close_at,
       registration_cost_cents, registration_cost_monastery_cents, max_registrations,
       max_registrations_sleep, updated_at, updated_by)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18,
       ?19, ?20, ?21, ?22)
     ON CONFLICT(event_year, walk) DO UPDATE SET
       edition_label = excluded.edition_label,
       event_date = excluded.event_date,
       arrival_date = excluded.arrival_date,
       details = excluded.details,
       schedule_arrival = excluded.schedule_arrival,
       schedule_walk = excluded.schedule_walk,
       schedule_route = excluded.schedule_route,
       schedule_closing = excluded.schedule_closing,
       card_name = excluded.card_name,
       card_tagline = excluded.card_tagline,
       card_description = excluded.card_description,
       card_motto = excluded.card_motto,
       registration_open_at = excluded.registration_open_at,
       registration_close_at = excluded.registration_close_at,
       registration_cost_cents = excluded.registration_cost_cents,
       registration_cost_monastery_cents = excluded.registration_cost_monastery_cents,
       max_registrations = excluded.max_registrations,
       max_registrations_sleep = excluded.max_registrations_sleep,
       updated_at = excluded.updated_at,
       updated_by = excluded.updated_by`
  )
    .bind(
      input.year,
      input.walk,
      input.editionLabel,
      input.eventDate,
      input.arrivalDate,
      input.details,
      input.scheduleArrival,
      input.scheduleWalk,
      input.scheduleRoute,
      input.scheduleClosing,
      input.cardName,
      input.cardTagline,
      input.cardDescription,
      input.cardMotto,
      input.opensAt,
      input.closesAt,
      input.costCents,
      input.monasteryCostCents,
      input.maxRegistrations,
      input.maxRegistrationsSleep,
      Date.now(),
      updatedBy
    )
    .run();
}

export type GeneralInput = Record<GeneralKey, string | null>;

/** Valida os ajustes gerais. Vazio = volta ao padrão (apaga a chave). */
export function validateGeneralSettings(
  body: Record<string, unknown>
): { ok: true; value: GeneralInput } | { ok: false; error: string } {
  const checks: Record<GeneralKey, [(value: unknown) => string | null, string]> = {
    payment_deadline_hours: [
      v => {
        const n = intIn(1, MAX_PAYMENT_DEADLINE_HOURS)(v);
        return n === null ? null : String(n);
      },
      "invalid_payment_deadline_hours",
    ],
    max_registrations_staff: [
      v => {
        // 999999 é o "sem limite" que a env usa para a equipe.
        const n = intIn(0, 999_999)(v);
        return n === null ? null : String(n);
      },
      "invalid_max_registrations_staff",
    ],
    photo_price_cents: [
      v => {
        const n = intIn(1, MAX_CENTS)(v);
        return n === null ? null : String(n);
      },
      "invalid_photo_price",
    ],
    photo_download_days: [
      v => {
        const n = intIn(1, 3650)(v);
        return n === null ? null : String(n);
      },
      "invalid_photo_download_days",
    ],
    photo_sale_until: [isoInstant, "invalid_photo_sale_until"],
  };

  const value = {} as GeneralInput;
  for (const key of GENERAL_KEYS) {
    const [parse, error] = checks[key];
    const check = optional(body[key], parse);
    if (!check.ok) return { ok: false, error };
    value[key] = check.value;
  }
  return { ok: true, value };
}

export async function saveGeneralSettings(
  DB: D1Database,
  input: GeneralInput,
  updatedBy: string
): Promise<void> {
  const now = Date.now();
  const statements = GENERAL_KEYS.map(key =>
    input[key] === null
      ? DB.prepare(`DELETE FROM app_settings WHERE key = ?1`).bind(key)
      : DB.prepare(
          `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at,
             updated_by = excluded.updated_by`
        ).bind(key, input[key], now, updatedBy)
  );
  await DB.batch(statements);
}

export async function saveCurrentEdition(
  DB: D1Database,
  edition: Edition,
  updatedBy: string
): Promise<void> {
  const now = Date.now();
  const upsert = `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at,
      updated_by = excluded.updated_by`;
  await DB.batch([
    DB.prepare(upsert).bind("current_event_year", String(edition.year), now, updatedBy),
    DB.prepare(upsert).bind("current_walk", edition.walk, now, updatedBy),
  ]);
}

/** As caminhadas, na ordem do ano: Quaresma (mar), Agosto, Advento (dez). */
export const WALKS_IN_YEAR_ORDER: readonly Walk[] = ["quaresma", "agosto", "advento"];
