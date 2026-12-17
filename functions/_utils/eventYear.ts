/// <reference types="@cloudflare/workers-types" />

/**
 * Ano da edição em andamento.
 *
 * `registrations.event_year` nasceu com `DEFAULT 2026` (migration 025) só para
 * preencher as 747 linhas existentes e impedir NULL — num índice único de
 * várias colunas o SQLite deixa de aplicar a unicidade na linha em que alguma
 * coluna é NULL, e o CPF escaparia da regra "1 inscrição por edição".
 *
 * Esse default é rede vencida: em 2027 ele marcaria as inscrições novas como
 * 2026 sem erro nenhum. Por isso quem grava inscrição define o ano
 * EXPLICITAMENTE por aqui, e a fonte da verdade é a env EVENT_YEAR.
 */

export interface EventYearEnv {
  /** Ano da edição, ex.: "2027". Definido em wrangler.toml. */
  EVENT_YEAR?: string;
}

/** Usado só se a env sumir. Igual ao default da coluna, para não divergir. */
const FALLBACK_EVENT_YEAR = 2026;

/** Faixa de sanidade: pega env trocada por engano (ex.: "20226" ou "26"). */
const MIN_EVENT_YEAR = 2020;
const MAX_EVENT_YEAR = 2100;

export function getEventYear(env: EventYearEnv): number {
  const raw = env.EVENT_YEAR?.trim();
  if (!raw) {
    console.warn(`EVENT_YEAR ausente — usando ${FALLBACK_EVENT_YEAR}.`);
    return FALLBACK_EVENT_YEAR;
  }

  const year = Number(raw);
  if (!Number.isInteger(year) || year < MIN_EVENT_YEAR || year > MAX_EVENT_YEAR) {
    console.warn(`EVENT_YEAR inválido ("${raw}") — usando ${FALLBACK_EVENT_YEAR}.`);
    return FALLBACK_EVENT_YEAR;
  }

  return year;
}

/**
 * As caminhadas do ano (decidido em 17/12/2026 com o Padre).
 *
 * - `agosto`: a caminhada de sempre, perto de 02/08 (São Francisco de Assis e
 *   Perdão). Tudo o que existia antes desta data é dela.
 * - `quaresma`: a Caminhada Quaresmal, contemplando a Via Sacra. 1ª em 06/03/2027.
 * - `advento`: no tempo do Advento. Ainda sem data nem detalhes.
 *
 * O ano sozinho deixou de identificar a edição: em 2027 há uma caminhada em
 * março e outra em agosto. A edição passa a ser o PAR (ano, caminhada), e é
 * esse par que vai em `registrations` (migration 040).
 */
export const WALKS = ["agosto", "quaresma", "advento"] as const;
export type Walk = (typeof WALKS)[number];

export interface EventWalkEnv extends EventYearEnv {
  /** Caminhada em andamento: "agosto" | "quaresma" | "advento". */
  EVENT_WALK?: string;
}

/** Igual ao default da coluna (migration 040), para não divergir. */
const FALLBACK_WALK: Walk = "agosto";

export function isWalk(value: unknown): value is Walk {
  return typeof value === "string" && (WALKS as readonly string[]).includes(value);
}

/**
 * A caminhada da edição em andamento.
 *
 * ⚠️ Mesmo cuidado do EVENT_YEAR: a env é a fonte da verdade. Trocar de
 * caminhada (quaresma → agosto) é trocar EVENT_WALK, e esquecer faz a inscrição
 * de agosto nascer marcada como quaresma sem erro nenhum.
 */
export function getEventWalk(env: EventWalkEnv): Walk {
  const raw = env.EVENT_WALK?.trim().toLowerCase();
  if (!raw) return FALLBACK_WALK;
  if (!isWalk(raw)) {
    console.warn(`EVENT_WALK inválido ("${raw}") — usando ${FALLBACK_WALK}.`);
    return FALLBACK_WALK;
  }
  return raw;
}

/** A edição em andamento: o par (ano, caminhada). */
export interface Edition {
  year: number;
  walk: Walk;
}

export function getCurrentEdition(env: EventWalkEnv): Edition {
  return { year: getEventYear(env), walk: getEventWalk(env) };
}

/** Nome da caminhada para e-mail e tela. */
export function walkLabel(walk: Walk): string {
  switch (walk) {
    case "quaresma":
      return "Caminhada Quaresmal";
    case "advento":
      return "Caminhada do Advento";
    default:
      return "Caminho do Perdão";
  }
}

/**
 * Ano da última caminhada de AGOSTO que pode já ter acontecido.
 *
 * O histórico do peregrino (anos declarados, estrada das edições, medalhas)
 * conta edições de AGOSTO: 2008 = 1ª, 2026 = 19ª. Até 17/12/2026 isso era o
 * próprio EVENT_YEAR. Com a Quaresma, EVENT_YEAR passa a 2027 já em janeiro —
 * e a estrada mostraria a 20ª edição como feita, e o formulário deixaria
 * declarar "caminhei em 2027" meses antes de agosto.
 *
 * - agosto: o ano da edição;
 * - quaresma (março): agosto daquele ano ainda não aconteceu → ano anterior;
 * - advento (dezembro): agosto daquele ano já aconteceu → o próprio ano.
 */
export function getHistoryYear(env: EventWalkEnv): number {
  const { year, walk } = getCurrentEdition(env);
  return walk === "quaresma" ? year - 1 : year;
}
