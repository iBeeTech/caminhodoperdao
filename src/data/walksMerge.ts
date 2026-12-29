import type { WalkInfo, WalkKey } from "./walks";

/**
 * Datas do `/admin/caminhadas` (migration 045) por cima do texto fixo de
 * `walks.ts`. Arquivo à parte, sem imagem, para dar para testar no jest.
 */

/** Uma caminhada como `GET /api/walks` devolve. */
export interface ServerWalk {
  year: number;
  walk: WalkKey;
  isCurrent: boolean;
  editionLabel: string | null;
  eventDate: string | null;
  arrivalDate: string | null;
  details: string[];
  scheduleArrival: string[];
  scheduleWalk: string[];
  scheduleRoute?: string[];
  scheduleClosing?: string[];
  /** Textos do cartão; null = o texto do código. */
  card?: {
    name: string | null;
    tagline: string | null;
    description: string | null;
    motto: string | null;
  };
  registration: {
    opensAt: string;
    closesAt: string;
    spots: number | null;
    priceCents?: number | null;
  } | null;
}

/** "2027-08-01" → "1º de agosto de 2027". */
export function longDate(isoDay: string): string {
  const label = new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return label.replace(/^1 de /, "1º de ");
}

/** "2027-07-31" → "31 de julho de 2027" (dia com dois dígitos, como no cronograma). */
export function scheduleDate(isoDay: string): string {
  return new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Hoje no fuso de Brasília, "AAAA-MM-DD". */
function todayInBrasilia(now: number): string {
  return new Date(now - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Junta o que o admin configurou com o texto fixo de cada caminhada (nome,
 * descrição, lema, cartaz continuam no código).
 *
 * Para cada caminhada vale a PRÓXIMA edição com data (data do Caminho hoje ou
 * depois). Se o admin tem a caminhada mas nenhuma data por vir, ela aparece
 * "Em preparação". Caminhada que o servidor não conhece (ou sem resposta,
 * ou migration 045 não aplicada) fica como está no código.
 */
export function mergeServerWalks(
  walks: WalkInfo[],
  server: ServerWalk[],
  now: number = Date.now()
): WalkInfo[] {
  const today = todayInBrasilia(now);
  return walks.map(walk => {
    const rows = server.filter(row => row.walk === walk.key);
    if (rows.length === 0) return walk;

    const upcoming = rows
      .filter(row => row.eventDate && row.eventDate >= today)
      .sort((a, b) => (a.eventDate! < b.eventDate! ? -1 : 1))[0];

    // Textos do cartão, campo a campo: o da próxima edição; senão o da edição
    // mais recente que tenha o campo; senão o do código. Assim, criar a edição
    // do ano seguinte só com a data não apaga o nome e o lema já escritos.
    const byRecency = [...(upcoming ? [upcoming] : []), ...[...rows].sort((a, b) => b.year - a.year)];
    const pick = (field: keyof NonNullable<ServerWalk["card"]>): string | null | undefined => {
      for (const row of byRecency) {
        const value = row.card?.[field];
        if (value) return value;
      }
      return undefined;
    };
    // "-" no admin = não mostrar (para lema e frase que o código tem).
    const hidden = (value: string | null | undefined, fallback: string | null) =>
      value === undefined ? fallback : value === "-" ? null : value;
    const texts = {
      name: pick("name") ?? walk.name,
      tagline: hidden(pick("tagline"), walk.tagline) ?? "",
      description: pick("description") ?? walk.description,
      motto: hidden(pick("motto"), walk.motto),
    };

    if (!upcoming || !upcoming.eventDate) return { ...walk, ...texts, next: null };

    const sameEdition = walk.next?.year === upcoming.year;
    return {
      ...walk,
      ...texts,
      // Cartaz é de uma edição específica: outra edição não herda o cartaz.
      poster: sameEdition ? walk.poster : null,
      next: {
        editionLabel: upcoming.editionLabel,
        year: upcoming.year,
        dateLabel: longDate(upcoming.eventDate),
        isoDate: upcoming.eventDate,
        details: upcoming.details,
        registration: upcoming.registration,
        schedule: {
          arrivalDate: upcoming.arrivalDate,
          eventDate: upcoming.eventDate,
          arrivalItems: upcoming.scheduleArrival,
          walkItems: upcoming.scheduleWalk,
          routeItems: upcoming.scheduleRoute ?? [],
          closingLines: upcoming.scheduleClosing ?? [],
        },
      },
    };
  });
}

/**
 * A caminhada que vem primeiro no calendário (hoje ou depois), para a home dar
 * destaque a ela. `undefined` se nenhuma tem data por vir.
 */
export function nextWalk(walks: WalkInfo[], now: number = Date.now()): WalkInfo | undefined {
  const today = todayInBrasilia(now);
  const dateOf = (walk: WalkInfo) => walk.next?.isoDate ?? "";
  return walks
    .filter(walk => dateOf(walk) >= today)
    .sort((a, b) => dateOf(a).localeCompare(dateOf(b)))[0];
}

/** "Abertura das inscrições prevista para...", enquanto não há data marcada. */
export function registrationForecast(walk: WalkInfo): string | null {
  if (!walk.next || walk.next.registration) return null;
  return walk.registrationForecast?.year === walk.next.year ? walk.registrationForecast.label : null;
}

/** "05/01 às 09h" (ou "às 09h30"); à meia-noite fica só o dia. Horário de Brasília. */
export function openingLabel(when: string | number): string {
  const brasilia = new Date(new Date(when).getTime() - 3 * 60 * 60 * 1000).toISOString();
  const day = `${brasilia.slice(8, 10)}/${brasilia.slice(5, 7)}`;
  const [hour, minute] = [brasilia.slice(11, 13), brasilia.slice(14, 16)];
  if (hour === "00" && minute === "00") return day;
  return `${day} às ${hour}h${minute === "00" ? "" : minute}`;
}
