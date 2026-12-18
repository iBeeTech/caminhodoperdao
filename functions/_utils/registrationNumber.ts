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

/**
 * Próximo número livre de uma sequência ("" para peregrino, "S-" staff,
 * "M-" inscrição manual, "C-" cortesia criada no admin, "T-" PIX de teste de
 * R$ 1,00, migration 048) na edição (ano + caminhada).
 *
 * Usa o MAIOR número já gravado na edição + 1, em qualquer status. Antes era
 * COUNT(pagas) + 1, que repetia número sempre que uma inscrição numerada era
 * cancelada (a contagem caía e o próximo pegava um número que já existe) — e,
 * com o índice único de registration_number, essa inscrição nunca conseguia
 * ser confirmada.
 */
export async function nextSequenceNumber(
  DB: D1Database,
  prefix: "" | "S-" | "M-" | "C-" | "T-",
  year: number,
  walk: Walk
): Promise<string> {
  const tail = `-${year}${WALK_SUFFIX[walk]}`;
  const { results } = await DB.prepare(
    "SELECT registration_number AS n FROM registrations WHERE registration_number GLOB ?1"
  )
    .bind(`${prefix}[0-9]*${tail}`)
    .all<{ n: string | null }>();

  const pattern = new RegExp(`^${prefix}(\\d+)${tail.replace(/[-]/g, "\\-")}$`);
  let max = 0;
  for (const row of results ?? []) {
    const match = row?.n ? pattern.exec(row.n) : null;
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}${formatRegistrationNumber(max + 1, year, walk)}`;
}

/**
 * A cobrança desta inscrição foi de teste (R$ 1,00, migration 048)? Consulta à
 * parte e tolerante: sem a coluna (048 não aplicada), confirmar pagamento tem
 * de continuar funcionando, com a numeração de sempre.
 */
async function isTestRegistration(DB: D1Database, registrationId: string): Promise<boolean> {
  try {
    const row = await DB.prepare("SELECT test_payment FROM registrations WHERE id = ?1")
      .bind(registrationId)
      .first<{ test_payment: number | null }>();
    return Number(row?.test_payment) === 1;
  } catch {
    return false;
  }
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
  const prefix = (await isTestRegistration(DB, registrationId)) ? "T-" : "";
  return nextSequenceNumber(DB, prefix, year, walk);
}

function isNumberConflict(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("UNIQUE") && message.includes("registration_number");
}

const MAX_NUMBER_ATTEMPTS = 5;

/**
 * Confirma a inscrição como paga e dá a ela um número, só se ainda não tiver.
 *
 * Dois pagamentos no mesmo instante calculam o mesmo "próximo número"; o índice
 * único de registration_number recusa o segundo UPDATE, e aqui ele tenta de
 * novo com o número seguinte (até 5 vezes).
 *
 * `fromStatuses` limita de que status a inscrição pode ser promovida.
 * Retorna o número gravado, ou null se outra chamada já tinha numerado.
 */
export async function assignRegistrationNumber(
  DB: D1Database,
  registrationId: string,
  fromStatuses: Array<"PENDING" | "PAID" | "CANCELED">,
  paidAt: number = Date.now()
): Promise<string | null> {
  const statusList = fromStatuses.map((status) => `'${status}'`).join(", ");
  let lastError: unknown = null;

  for (let attempt = 0; attempt < MAX_NUMBER_ATTEMPTS; attempt += 1) {
    const number = await nextRegistrationNumber(DB, registrationId);
    try {
      const result = await DB.prepare(
        `UPDATE registrations
            SET status = 'PAID', paid_at = COALESCE(paid_at, ?1), registration_number = ?2
          WHERE id = ?3 AND registration_number IS NULL AND status IN (${statusList})`
      )
        .bind(paidAt, number, registrationId)
        .run();
      return result?.meta?.changes ? number : null;
    } catch (error) {
      if (!isNumberConflict(error)) throw error;
      lastError = error;
      console.warn(`Número ${number} já usado; tentando o próximo (tentativa ${attempt + 1}).`);
    }
  }
  throw lastError ?? new Error("registration_number_conflict");
}
