/// <reference types="@cloudflare/workers-types" />
import { Edition } from "./eventYear";
import { walkDayEndsAt } from "./walkDay";

/**
 * Regras de quando uma vaga pode mudar de dono (transferência, migration 034).
 * Usadas pela transferência e pela conferência do código, para a tela recusar
 * logo no código em vez de no fim do formulário.
 */

/**
 * true quando já passou o dia da caminhada da edição. Edição sem data em
 * `walkDay.ts` só continua aberta enquanto for a edição em andamento (env
 * EVENT_YEAR/EVENT_WALK): qualquer outra sem data é tratada como encerrada.
 */
export function isPastWalkDay(
  year: number,
  walk: Edition["walk"],
  current: Edition,
  now: number
): boolean {
  const endsAt = walkDayEndsAt(year, walk);
  if (endsAt !== null) return now > endsAt;
  return !(year === current.year && walk === current.walk);
}

/**
 * Por que a vaga não pode mudar de dono agora, ou null se pode. A inscrição
 * tem de estar ativa, e quem já passou pelo credenciamento não passa a vaga
 * adiante: o QR seria trocado, mas a baixa da portaria ficaria em nome de
 * quem cedeu.
 */
export async function blockedRegistration(DB: D1Database, registrationId: string) {
  const row = await DB.prepare(
    `SELECT status, checked_in_at, is_staff FROM registrations WHERE id = ?1`
  )
    .bind(registrationId)
    .first<{ status: string; checked_in_at: string | null; is_staff: number }>();
  if (!row || (row.status !== "PAID" && row.status !== "PENDING")) {
    return "transfer_registration_inactive";
  }
  if (row.checked_in_at) return "registration_checked_in";
  // Vaga da equipe é da pessoa, não do lugar: quem recebesse entraria de graça.
  if (row.is_staff === 1) return "staff_registration";
  return null;
}
