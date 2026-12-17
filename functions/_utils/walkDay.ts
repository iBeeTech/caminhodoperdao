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
export function walkDayEndsAt(year: number, walk: Walk): number | null {
  const isoDate = WALK_DAYS[`${year}-${walk}`];
  if (!isoDate) return null;
  return Date.parse(`${isoDate}T23:59:59.999-03:00`);
}
