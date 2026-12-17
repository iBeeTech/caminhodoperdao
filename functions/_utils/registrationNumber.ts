/// <reference types="@cloudflare/workers-types" />
import { Walk, isWalk } from "./eventYear";

/**
 * Número da inscrição paga, sequencial DENTRO da edição (ano + caminhada).
 *
 * Antes (até 17/12/2026) o número era "NNN-AAAA" e a contagem olhava todas as
 * inscrições pagas com aquele sufixo de ano. Com a Quaresma e agosto no mesmo
 * ano, as duas caminhadas disputariam a mesma sequência e o 001 de agosto
 * nunca existiria. Agora:
 *
 * - agosto mantém o formato de sempre: "001-2027";
 * - quaresma ganha sufixo: "001-2027-Q";
 * - advento: "001-2027-A".
 *
 * O ano e a caminhada saem da PRÓPRIA inscrição, não do relógio nem da env —
 * uma confirmação de pagamento que chega atrasada continua numerada na edição
 * em que a pessoa se inscreveu.
 */

const WALK_SUFFIX: Record<Walk, string> = {
  agosto: "",
  quaresma: "-Q",
  advento: "-A",
};

export function formatRegistrationNumber(sequence: number, year: number, walk: Walk): string {
  return `${String(sequence).padStart(3, "0")}-${year}${WALK_SUFFIX[walk]}`;
}

export async function nextRegistrationNumber(
  DB: D1Database,
  registrationId: string
): Promise<string> {
  const reg = await DB.prepare("SELECT event_year, walk FROM registrations WHERE id = ?1")
    .bind(registrationId)
    .first<{ event_year: number | null; walk: string | null }>();

  const year = reg?.event_year ?? new Date().getFullYear();
  const walk: Walk = isWalk(reg?.walk) ? (reg?.walk as Walk) : "agosto";

  const row = await DB.prepare(
    `SELECT COUNT(*) AS count FROM registrations
      WHERE status = 'PAID' AND registration_number IS NOT NULL
        AND event_year = ?1 AND walk = ?2`
  )
    .bind(year, walk)
    .first<{ count: number }>();

  return formatRegistrationNumber((row?.count ?? 0) + 1, year, walk);
}
