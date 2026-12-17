/// <reference types="@cloudflare/workers-types" />
import type { Edition } from "./eventYear";

export interface CheckinRow {
  id: string;
  name: string;
  status: string;
  checked_in_at: string | null;
  checked_in_by: string | null;
}

export type CheckinFailure =
  /** Id não existe na tabela. */
  | "not_found"
  /** Existe, mas não está PAID — não se credencia quem não confirmou pagamento. */
  | "not_paid"
  /** Alguém já deu a baixa antes (a linha devolvida diz quem e quando). */
  | "already_checked_in"
  /** Desfazer em quem nunca foi credenciado. */
  | "not_checked_in"
  /** QR de outra caminhada (ex.: código de agosto lido na Quaresma). */
  | "other_edition";

export type CheckinResult =
  | { ok: true; row: CheckinRow }
  | { ok: false; reason: CheckinFailure; row: CheckinRow | null };

const SELECT_ROW =
  "SELECT id, name, status, checked_in_at, checked_in_by FROM registrations WHERE id = ?";

export async function getRegistrationCheckin(
  DB: D1Database,
  id: string
): Promise<CheckinRow | null> {
  const row = await DB.prepare(SELECT_ROW).bind(id).first<CheckinRow>();
  return row ?? null;
}

/**
 * Dá a baixa do credenciamento.
 *
 * O UPDATE é condicional (`checked_in_at IS NULL`): no dia do evento vários
 * voluntários credenciam ao mesmo tempo, e é o próprio banco que garante que só
 * a primeira baixa vale. Quando nada muda, relemos a linha para dizer o motivo —
 * em especial "já credenciado por fulano às tal hora", que é a informação que o
 * segundo voluntário precisa ver em vez de um sucesso falso.
 */
export async function checkInRegistration(
  DB: D1Database,
  id: string,
  by: string,
  /**
   * Hora real da leitura, quando ela foi feita SEM sinal e só agora chegou ao
   * servidor (fila offline do leitor de QR). Formato do SQLite, em UTC
   * ("2027-03-06 23:04:10"). Sem ela, vale a hora do banco.
   */
  at: string | null = null
): Promise<CheckinResult> {
  const result = await DB.prepare(
    `UPDATE registrations
     SET checked_in_at = COALESCE(?3, datetime('now')), checked_in_by = ?1
     WHERE id = ?2 AND status = 'PAID' AND checked_in_at IS NULL`
  )
    .bind(by, id, at)
    .run();

  const row = await getRegistrationCheckin(DB, id);
  if ((result.meta?.changes ?? 0) > 0) {
    // Acabamos de atualizar esta linha, então ela existe.
    return { ok: true, row: row as CheckinRow };
  }
  if (!row) return { ok: false, reason: "not_found", row: null };
  if (row.checked_in_at) return { ok: false, reason: "already_checked_in", row };
  return { ok: false, reason: "not_paid", row };
}

/**
 * Desfaz a baixa (clique errado é o erro mais provável às 6h da manhã).
 * Não exige PAID: se a inscrição mudar de status depois da baixa, ainda assim
 * tem de ser possível corrigir o engano.
 */
export async function undoCheckIn(DB: D1Database, id: string): Promise<CheckinResult> {
  const result = await DB.prepare(
    `UPDATE registrations
     SET checked_in_at = NULL, checked_in_by = NULL
     WHERE id = ?1 AND checked_in_at IS NOT NULL`
  )
    .bind(id)
    .run();

  const row = await getRegistrationCheckin(DB, id);
  if ((result.meta?.changes ?? 0) > 0) {
    return { ok: true, row: row as CheckinRow };
  }
  if (!row) return { ok: false, reason: "not_found", row: null };
  return { ok: false, reason: "not_checked_in", row };
}

// ---------------------------------------------------------------------------
// QR code (migration 041)
// ---------------------------------------------------------------------------

/** 16 bytes aleatórios em hex: 32 caracteres, impossível de adivinhar. */
const TOKEN_RE = /^[0-9a-f]{32}$/;

export function newCheckinToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Extrai o token do que o leitor leu.
 *
 * O QR leva uma URL (`…/admin/credenciamento/qr?t=<token>`) e não o token puro:
 * assim, se a câmera do celular abrir o código fora do leitor, cai direto na
 * tela da equipe. Aceita também o token puro, para busca digitada. Qualquer
 * outra coisa (um PIX, um link qualquer) devolve null.
 */
export function parseCheckinToken(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  const lower = text.toLowerCase();
  if (TOKEN_RE.test(lower)) return lower;
  try {
    const url = new URL(text);
    const t = (url.searchParams.get("t") || "").toLowerCase();
    return TOKEN_RE.test(t) ? t : null;
  } catch {
    return null;
  }
}

/**
 * Garante que a inscrição tem token e devolve o token.
 *
 * Inscrições antigas ganharam o token na migration 041; as criadas depois
 * ganham aqui, na primeira vez em que alguém pede o QR. O UPDATE só escreve se
 * ainda estiver vazio, então duas chamadas simultâneas não trocam o código uma
 * da outra: a segunda relê o que a primeira gravou.
 */
export async function ensureCheckinToken(DB: D1Database, id: string): Promise<string | null> {
  await DB.prepare(
    "UPDATE registrations SET checkin_token = ?1 WHERE id = ?2 AND checkin_token IS NULL"
  )
    .bind(newCheckinToken(), id)
    .run();
  const row = await DB.prepare("SELECT checkin_token FROM registrations WHERE id = ?1")
    .bind(id)
    .first<{ checkin_token: string | null }>();
  return row?.checkin_token ?? null;
}

/**
 * Dá token a todas as inscrições da edição que ainda não têm. Chamado pela
 * lista do credenciamento: o leitor guarda a lista no celular para funcionar
 * sem sinal, e uma linha sem token seria uma pessoa que o QR não acha.
 */
export async function ensureEditionCheckinTokens(DB: D1Database, edition: Edition): Promise<void> {
  await DB.prepare(
    `UPDATE registrations
        SET checkin_token = lower(hex(randomblob(16)))
      WHERE checkin_token IS NULL AND event_year = ?1 AND walk = ?2`
  )
    .bind(edition.year, edition.walk)
    .run();
}

/** O que a equipe precisa ver na portaria quando o QR é lido. */
export interface CheckinCard extends CheckinRow {
  event_year: number | null;
  walk: string | null;
  is_staff: number;
  sleep_at_monastery: number;
  allergy_medication_details: string | null;
  dietary_restriction_details: string | null;
}

/** O cartão que a tela mostra depois da leitura (nome, alertas, quem credenciou). */
export function checkinCardView(card: CheckinCard | null) {
  if (!card) return null;
  return {
    id: card.id,
    name: card.name,
    status: card.status,
    checked_in_at: card.checked_in_at,
    checked_in_by: card.checked_in_by,
    event_year: card.event_year,
    walk: card.walk,
    is_staff: card.is_staff,
    sleep_at_monastery: card.sleep_at_monastery,
    allergy_medication_details: card.allergy_medication_details,
    dietary_restriction_details: card.dietary_restriction_details,
  };
}

const SELECT_CARD = `SELECT id, name, status, checked_in_at, checked_in_by, event_year, walk,
        is_staff, sleep_at_monastery, allergy_medication_details, dietary_restriction_details
   FROM registrations`;

export async function findByCheckinToken(DB: D1Database, token: string): Promise<CheckinCard | null> {
  const row = await DB.prepare(`${SELECT_CARD} WHERE checkin_token = ?1`)
    .bind(token)
    .first<CheckinCard>();
  return row ?? null;
}

export async function getCheckinCard(DB: D1Database, id: string): Promise<CheckinCard | null> {
  const row = await DB.prepare(`${SELECT_CARD} WHERE id = ?1`).bind(id).first<CheckinCard>();
  return row ?? null;
}

export type TokenCheckinResult =
  | { ok: true; card: CheckinCard }
  | { ok: false; reason: CheckinFailure; card: CheckinCard | null };

/**
 * Baixa pelo QR. Mesma baixa da lista (`checkInRegistration`), com uma trava a
 * mais: o código tem de ser da caminhada em andamento. Sem ela, um QR de agosto
 * guardado no celular credenciaria alguém na Quaresma sem inscrição.
 */
export async function checkInByToken(
  DB: D1Database,
  token: string,
  by: string,
  edition: Edition,
  at: string | null = null
): Promise<TokenCheckinResult> {
  const card = await findByCheckinToken(DB, token);
  if (!card) return { ok: false, reason: "not_found", card: null };
  if (card.event_year !== edition.year || (card.walk ?? "agosto") !== edition.walk) {
    return { ok: false, reason: "other_edition", card };
  }
  const result = await checkInRegistration(DB, card.id, by, at);
  const fresh = {
    ...card,
    status: result.row?.status ?? card.status,
    checked_in_at: result.row?.checked_in_at ?? null,
    checked_in_by: result.row?.checked_in_by ?? null,
  };
  return result.ok ? { ok: true, card: fresh } : { ok: false, reason: result.reason, card: fresh };
}

/** Janela aceita para a hora de uma leitura feita sem sinal. */
const OFFLINE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/**
 * Converte a hora (epoch ms) que o celular anotou ao ler o QR sem sinal para o
 * formato da coluna. Fora da janela (relógio do celular errado, fila esquecida
 * por dias) devolve null e vale a hora do servidor — melhor uma hora um pouco
 * atrasada do que uma inventada.
 */
export function offlineCheckinTime(value: unknown, now = Date.now()): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value > now + CLOCK_SKEW_MS || value < now - OFFLINE_MAX_AGE_MS) return null;
  return new Date(value).toISOString().slice(0, 19).replace("T", " ");
}
