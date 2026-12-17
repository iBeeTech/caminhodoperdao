/** Tipos e contas da tela `/admin/caminhadas`. Sem React, para dar para testar. */

export type WalkKey = "quaresma" | "agosto" | "advento";

export const WALKS_IN_YEAR_ORDER: readonly WalkKey[] = ["quaresma", "agosto", "advento"];

export const WALK_NAMES: Record<WalkKey, string> = {
  quaresma: "Caminhada Quaresmal",
  agosto: "Caminho do Perdão (agosto)",
  advento: "Caminhada do Advento",
};

export interface WalkSettingsView {
  year: number;
  walk: WalkKey;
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
  updatedAt: number;
  updatedBy: string | null;
}

export type GeneralKey =
  | "payment_deadline_hours"
  | "max_registrations_staff"
  | "photo_price_cents"
  | "photo_download_days"
  | "photo_sale_until";

export interface SettingsState {
  tableMissing: boolean;
  /** Só o admin geral salva; o servidor diz quem é. */
  canEdit: boolean;
  paymentDeadlineHours: number;
  /** Ajustes gerais gravados no banco (o que não está aqui usa o padrão). */
  general: Partial<Record<GeneralKey, string>>;
  /** O padrão de cada ajuste geral (env ou código). */
  generalDefaults: Record<GeneralKey, string | null>;
  current: { year: number; walk: WalkKey; label: string; source: "admin" | "env" };
  effective: {
    opensAt: number;
    closesAt: number | null;
    isOpen: boolean;
    isClosed: boolean;
    isForced: boolean;
    priceCents: number | null;
    monasteryPriceCents: number | null;
    maxRegistrations: number;
    maxRegistrationsSleep: number;
    taken: number | null;
    configuredHere: boolean;
  };
  envDefaults: {
    year: number | null;
    walk: WalkKey | null;
    opensAt: string | null;
    closesAt: string | null;
    costCents: number | null;
    monasteryCostCents: number | null;
    maxRegistrations: number | null;
    maxRegistrationsSleep: number | null;
  };
  walks: WalkSettingsView[];
}

/** Brasil sem horário de verão desde 2019: Brasília é sempre UTC−3. */
const BRASILIA_OFFSET_MS = 3 * 60 * 60 * 1000;

/** ISO com fuso → valor de `<input type="datetime-local">` no horário de Brasília. */
export function isoToBrasiliaInput(iso: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Date(ms - BRASILIA_OFFSET_MS).toISOString().slice(0, 16);
}

/**
 * "2027-01-05T00:00" (Brasília) → "2027-01-05T00:00:00-03:00". Vazio → null.
 * O encerramento vai com :59 — "até 23:59" inclui o minuto inteiro.
 */
export function brasiliaInputToIso(value: string, endOfMinute = false): string | null {
  const clean = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clean)) return null;
  return `${clean}:${endOfMinute ? "59" : "00"}-03:00`;
}

/** Campo não mexido: devolve o valor gravado como está (com os segundos). */
export function keepOrConvert(input: string, stored: string | null, endOfMinute = false): string | null {
  if (stored && isoToBrasiliaInput(stored) === input) return stored;
  return brasiliaInputToIso(input, endOfMinute);
}

export function centsToInput(cents: number | null): string {
  if (cents === null) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}

/**
 * "100", "99,90", "1.234,56", "99.90" → centavos. Vazio → null.
 * `undefined` = não deu para ler (a tela avisa em vez de salvar errado).
 */
export function inputToCents(value: string): number | null | undefined {
  let clean = value.replace(/R\$|\s/g, "");
  if (!clean) return null;
  if (clean.includes(",")) clean = clean.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return undefined;
  const cents = Math.round(Number(clean) * 100);
  return cents > 0 ? cents : undefined;
}

export function formatMoney(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatWhen(ms: number): string {
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

const iso = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Regra do Caminho de agosto (dita pelo organizador em 17/12/2026): sempre de
 * sábado para domingo, no fim de semana mais próximo de 02/08.
 * 2027: chegada sábado 31/07, Caminho domingo 01/08.
 *
 * Distância de um fim de semana = o dia dele mais perto de 02/08. Empate (02/08
 * numa quarta) fica com o fim de semana de ANTES.
 */
export function suggestAgostoDates(year: number): { arrival: string; event: string } {
  const target = Date.UTC(year, 7, 2);
  const day = 24 * 60 * 60 * 1000;
  let best: { saturday: number; distance: number } | null = null;
  for (let offset = -7; offset <= 7; offset++) {
    const candidate = target + offset * day;
    if (new Date(candidate).getUTCDay() !== 6) continue;
    const distance = Math.min(Math.abs(candidate - target), Math.abs(candidate + day - target));
    if (!best || distance < best.distance) best = { saturday: candidate, distance };
  }
  const saturday = best!.saturday;
  return { arrival: iso(new Date(saturday)), event: iso(new Date(saturday + day)) };
}

export function messageForError(code: string | undefined): string {
  switch (code) {
    case "forbidden_not_super_admin":
      return "Só o admin geral pode mudar isso.";
    case "invalid_opens_at":
    case "invalid_closes_at":
      return "Data de inscrição inválida.";
    case "registration_dates_incomplete":
      return "Preencha a abertura e o encerramento, ou deixe os dois em branco.";
    case "closes_before_opens":
      return "O encerramento precisa ser depois da abertura.";
    case "invalid_event_date":
      return "Data do Caminho inválida.";
    case "invalid_arrival_date":
      return "Data de chegada inválida.";
    case "arrival_after_event":
      return "A chegada precisa ser no dia do Caminho ou antes.";
    case "invalid_cost":
    case "invalid_monastery_cost":
      return "Valor inválido.";
    case "invalid_max_registrations":
    case "invalid_max_registrations_sleep":
      return "Número de vagas inválido.";
    case "invalid_details":
    case "invalid_schedule_arrival":
    case "invalid_schedule_walk":
      return "Texto longo demais.";
    case "invalid_schedule_route":
    case "invalid_schedule_closing":
    case "invalid_card_tagline":
    case "invalid_card_description":
    case "invalid_card_motto":
      return "Texto longo demais.";
    case "invalid_card_name":
      return "Nome longo demais (até 80 letras).";
    case "invalid_edition_label":
      return "Edição longa demais (até 20 letras).";
    case "current_walk_incomplete":
      return "Esta é a caminhada em andamento: ela precisa de abertura, encerramento e vagas.";
    case "invalid_payment_deadline_hours":
      return "Prazo do PIX inválido (de 1 a 168 horas).";
    case "invalid_max_registrations_staff":
      return "Número de vagas da equipe inválido.";
    case "invalid_photo_price":
      return "Preço da foto inválido.";
    case "invalid_photo_download_days":
      return "Dias para baixar as fotos inválido.";
    case "invalid_photo_sale_until":
      return "Data do fim da venda de fotos inválida.";
    case "walk_not_configured":
      return "Antes de trocar, salve as datas de inscrição e as vagas desta caminhada.";
    case "migration_045_missing":
      return "A tabela desta tela ainda não existe no banco (migration 045).";
    default:
      return "Não foi possível salvar. Tente de novo.";
  }
}
