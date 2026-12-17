import { Walk } from "./eventYear";

/**
 * Dia de cada caminhada, por edição. Espelha `next.isoDate` de
 * `src/data/walks.ts` (o teste `walkDay.test.ts` confere que os dois batem).
 * Fica separado porque `walks.ts` importa o cartaz (imagem), que o bundle das
 * Functions não carrega.
 *
 * Edição que ainda não tem data anunciada não entra aqui.
 */
export const WALK_DAYS: Record<string, string> = {
  "2027-quaresma": "2027-03-06",
  "2027-agosto": "2027-08-01",
};

/**
 * Fim do dia da caminhada (23:59:59 em Brasília), em epoch ms. `null` quando a
 * data ainda não foi anunciada.
 */
/**
 * Datas do `/admin/caminhadas` (migration 045), postas aqui pelo middleware a
 * cada requisição. Data preenchida lá vale; sem data lá (ou sem a linha, ou
 * com o banco ilegível), vale o mapa acima — apagar a data no admin não pode
 * deixar a transferência aberta para sempre.
 */
let fromAdmin: Record<string, string | null> | null = null;

export function setWalkDays(
  rows: ReadonlyArray<{ event_year: number; walk: string; event_date: string | null }> | null
): void {
  if (!rows) {
    fromAdmin = null;
    return;
  }
  const next: Record<string, string | null> = {};
  for (const row of rows) next[`${row.event_year}-${row.walk}`] = row.event_date;
  fromAdmin = next;
}

export function walkDayEndsAt(year: number, walk: Walk): number | null {
  const key = `${year}-${walk}`;
  const isoDate = fromAdmin?.[key] ?? WALK_DAYS[key];
  if (!isoDate) return null;
  return Date.parse(`${isoDate}T23:59:59.999-03:00`);
}
