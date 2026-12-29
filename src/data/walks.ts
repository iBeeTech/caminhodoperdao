/**
 * As três caminhadas do ano pela rota do Caminho do Perdão.
 *
 * Decidido em 17/12/2026 com o Padre: além da caminhada de agosto, passam a
 * existir a Caminhada Quaresmal e a do Advento — mesma rota, intenções
 * diferentes. O servidor guarda a caminhada de cada inscrição em
 * `registrations.walk` (migration 040) com estas MESMAS chaves; a lista do
 * servidor está em `functions/_utils/eventYear.ts` (WALKS).
 *
 * ⚠️ Os textos da Quaresma saíram do CARTAZ da 1ª Caminhada Quaresmal. O Padre
 * mandou áudios explicando a intenção dela, que ainda não foram transcritos:
 * `draft: true` marca o que precisa ser revisado com esse conteúdo. Texto de
 * evento religioso não se chuta — na dúvida, fica o que o cartaz diz.
 *
 * ⚠️ Advento: sem data nem detalhes por enquanto. A tela diz exatamente isso,
 * sem inventar mês ou programação.
 */

import cartazQuaresma2027 from "../assets/cartaz-quaresma-2027.webp";

export type WalkKey = "quaresma" | "agosto" | "advento";

export interface WalkInfo {
  key: WalkKey;
  /** Nome completo, como no cartaz. */
  name: string;
  /** Rótulo curto, para selo e menu. */
  shortName: string;
  /** Tempo litúrgico / época do ano. */
  season: string;
  /** Frase que diz a intenção da caminhada. */
  tagline: string;
  /** Parágrafo de apresentação. */
  description: string;
  /** Próxima edição. `null` = ainda sem data anunciada. */
  next: {
    /** "1ª", "20ª"... `null` quando não se aplica. */
    editionLabel: string | null;
    year: number;
    /** Data por extenso para a tela. */
    dateLabel: string | null;
    isoDate: string | null;
    /** Detalhe prático (local, horário de chegada). */
    details: string[];
    /** Janela de inscrição, se já anunciada. ISO com fuso de Brasília. */
    registration: {
      opensAt: string;
      closesAt: string;
      spots: number | null;
      /** Valor da inscrição em centavos, quando já definido. */
      priceCents?: number | null;
    } | null;
    /**
     * Cronograma vindo do `/admin/caminhadas` (hoje só o de agosto usa). Sem
     * ele, o cronograma segue com o texto de `landing.json`.
     */
    schedule?: {
      arrivalDate: string | null;
      eventDate: string | null;
      arrivalItems: string[];
      walkItems: string[];
      /** Percurso e encerramento; vazio = texto de `landing.json`. */
      routeItems?: string[];
      closingLines?: string[];
    };
  } | null;
  /**
   * Previsão de abertura das inscrições de uma edição. Some sozinha quando o
   * admin grava as datas de verdade, e não vale para a edição de outro ano.
   */
  registrationForecast?: { year: number; label: string };
  /** Lema, quando houver. */
  motto: string | null;
  /** true = texto provisório, a revisar com a organização. */
  draft: boolean;
  /** Cartaz oficial da próxima edição, quando houver. */
  poster: { src: string; alt: string } | null;
}

export const WALKS: WalkInfo[] = [
  {
    key: "quaresma",
    name: "Caminhada Quaresmal",
    shortName: "Quaresma",
    season: "Tempo da Quaresma",
    tagline: "Rota de Espiritualidade, Oração e Evangelização contemplando a Via Sacra.",
    description:
      "Uma caminhada noturna pela rota do Caminho do Perdão no tempo da Quaresma, rezando a Via Sacra ao longo do percurso.",
    next: {
      editionLabel: "1ª",
      year: 2027,
      dateLabel: "6 de março de 2027",
      isoDate: "2027-03-06",
      // Horários informados pelo organizador em 28/12/2026 (antes eram 23h e
      // meia-noite). Caminhada noturna, sem pernoite no mosteiro.
      details: [
        "Credenciamento no Mosteiro de Claraval às 21h.",
        "Saída às 22h: a caminhada é feita durante a noite.",
        "Não há pernoite no mosteiro nesta caminhada.",
      ],
      registration: {
        // 9h: pedido do organizador em 28/12/2026 (antes era meia-noite).
        opensAt: "2027-01-05T09:00:00-03:00",
        closesAt: "2027-02-05T23:59:59-03:00",
        spots: 130,
        priceCents: 15000,
      },
    },
    motto: "Caminhar na fé é renovar o nosso encontro com Deus!",
    draft: true,
    // Cartaz enviado pelo organizador em 17/12/2026 (WebP, 768 px de largura),
    // com o horário trocado de 23 para 21 horas em 28/12/2026, a pedido dele.
    poster: {
      src: cartazQuaresma2027,
      alt:
        "Cartaz da 1ª Caminhada Quaresmal pela Rota do Caminho do Perdão: dia 6 de março de 2027, " +
        "chegada ao Mosteiro de Claraval às 21 horas para credenciamento. Peregrinos caminham ao " +
        "amanhecer diante de uma cruz com manto roxo e coroa de espinhos, com o mosteiro ao fundo. " +
        "Lema: Caminhar na fé é renovar o nosso encontro com Deus!",
    },
  },
  {
    key: "agosto",
    name: "Caminho do Perdão",
    shortName: "Agosto",
    season: "Caminhada Oficial",
    tagline: "O Caminho de sempre, perto de 2 de agosto, dia do Perdão de Assis.",
    description:
      "O Caminho que deu origem a tudo, feito todos os anos desde 2008.",
    next: {
      editionLabel: "20ª",
      year: 2027,
      // Confirmada pelo organizador em 04/08/2026 (ver src/data/editions.ts).
      dateLabel: "1º de agosto de 2027",
      isoDate: "2027-08-01",
      details: [],
      registration: null,
    },
    // Informado pelo organizador em 28/12/2026.
    registrationForecast: { year: 2027, label: "Abertura das inscrições prevista para Maio/27" },
    motto: null,
    draft: false,
    poster: null,
  },
  {
    key: "advento",
    name: "Caminhada do Advento",
    shortName: "Advento",
    season: "Tempo do Advento",
    tagline: "Uma caminhada para preparar o coração para o Natal.",
    description:
      "Estamos preparando uma caminhada no tempo do Advento. Data, percurso e inscrições serão anunciados ao longo de 2027.",
    next: null,
    motto: null,
    draft: false,
    poster: null,
  },
];

export function getWalk(key: WalkKey): WalkInfo {
  return WALKS.find(walk => walk.key === key) ?? WALKS[1];
}

export type RegistrationPhase = "soon" | "open" | "closed" | "unannounced";

/** Em que pé está a inscrição da próxima edição, pelo relógio do navegador. */
export function registrationPhase(walk: WalkInfo, now: number = Date.now()): RegistrationPhase {
  const registration = walk.next?.registration;
  if (!registration) return "unannounced";
  if (now < Date.parse(registration.opensAt)) return "soon";
  if (now > Date.parse(registration.closesAt)) return "closed";
  return "open";
}

/** "05/01" a partir do ISO, no fuso de Brasília. */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}
