import type { WalkInfo } from "../../../../src/data/walks";
import { ServerWalk, longDate, mergeServerWalks, nextWalk, openingLabel, registrationForecast, scheduleDate } from "../../../../src/data/walksMerge";

const base = (key: WalkInfo["key"], next: WalkInfo["next"]): WalkInfo => ({
  key,
  name: key,
  shortName: key,
  season: "",
  tagline: "",
  description: "",
  next,
  motto: null,
  draft: false,
  poster: { src: "cartaz.webp", alt: "" },
});

const quaresmaStatic = base("quaresma", {
  editionLabel: "1ª",
  year: 2027,
  dateLabel: "6 de março de 2027",
  isoDate: "2027-03-06",
  details: ["fixo"],
  registration: null,
});

const row = (over: Partial<ServerWalk>): ServerWalk => ({
  year: 2027,
  walk: "quaresma",
  isCurrent: true,
  editionLabel: "1ª",
  eventDate: "2027-03-06",
  arrivalDate: null,
  details: ["Credenciamento às 23h."],
  scheduleArrival: [],
  scheduleWalk: [],
  registration: { opensAt: "2027-01-05T00:00:00-03:00", closesAt: "2027-02-05T23:59:59-03:00", spots: 130 },
  ...over,
});

const NOW = Date.parse("2026-12-17T12:00:00-03:00");

describe("datas do admin por cima do texto do código", () => {
  it("formata as datas como o site já mostrava", () => {
    expect(longDate("2027-03-06")).toBe("6 de março de 2027");
    expect(longDate("2027-08-01")).toBe("1º de agosto de 2027");
    expect(scheduleDate("2027-07-31")).toBe("31 de julho de 2027");
    expect(scheduleDate("2027-08-01")).toBe("01 de agosto de 2027");
  });

  it("sem dados do servidor, fica o texto do código", () => {
    expect(mergeServerWalks([quaresmaStatic], [], NOW)).toEqual([quaresmaStatic]);
  });

  it("a próxima edição com data vem do admin, e o cartaz fica com a mesma edição", () => {
    const [merged] = mergeServerWalks([quaresmaStatic], [row({ eventDate: "2027-03-13" })], NOW);
    expect(merged.next).toMatchObject({
      isoDate: "2027-03-13",
      dateLabel: "13 de março de 2027",
      details: ["Credenciamento às 23h."],
      registration: { spots: 130 },
    });
    expect(merged.poster).not.toBeNull();
  });

  it("depois da data, sem edição nova, a caminhada fica 'em preparação'", () => {
    const after = Date.parse("2027-03-07T08:00:00-03:00");
    const [merged] = mergeServerWalks([quaresmaStatic], [row({})], after);
    expect(merged.next).toBeNull();
  });

  it("no dia do Caminho ainda mostra a edição", () => {
    const sameDay = Date.parse("2027-03-06T23:30:00-03:00");
    const [merged] = mergeServerWalks([quaresmaStatic], [row({})], sameDay);
    expect(merged.next?.isoDate).toBe("2027-03-06");
  });

  it("escolhe a edição mais próxima e não herda o cartaz de outra", () => {
    const rows = [row({ year: 2028, eventDate: "2028-02-26" }), row({})];
    const [merged] = mergeServerWalks([quaresmaStatic], rows, Date.parse("2027-04-01T12:00:00-03:00"));
    expect(merged.next?.year).toBe(2028);
    expect(merged.poster).toBeNull();
  });

  it("textos do cartão do admin trocam os do código; em branco fica o do código", () => {
    const withTexts = row({ card: { name: "Novo nome", tagline: null, description: null, motto: "Novo lema" } });
    const [merged] = mergeServerWalks([quaresmaStatic], [withTexts], NOW);
    expect(merged.name).toBe("Novo nome");
    expect(merged.motto).toBe("Novo lema");
    expect(merged.tagline).toBe(quaresmaStatic.tagline);
  });

  it("percurso e encerramento do admin vão para o cronograma", () => {
    const [merged] = mergeServerWalks(
      [quaresmaStatic],
      [row({ scheduleRoute: ["Parada no km 12"], scheduleClosing: ["A PAZ A TODOS."] })],
      NOW
    );
    expect(merged.next?.schedule).toMatchObject({
      routeItems: ["Parada no km 12"],
      closingLines: ["A PAZ A TODOS."],
    });
  });

  it("sem próxima edição, os textos vêm da edição mais recente", () => {
    const after = Date.parse("2027-03-07T08:00:00-03:00");
    const [merged] = mergeServerWalks(
      [quaresmaStatic],
      [row({ card: { name: "Nome 2027", tagline: null, description: null, motto: null } })],
      after
    );
    expect(merged.next).toBeNull();
    expect(merged.name).toBe("Nome 2027");
  });

  it("edição nova só com data não apaga os textos da anterior; '-' esconde o lema", () => {
    const rows = [
      row({ card: { name: "Nome escrito", tagline: null, description: null, motto: "-" } }),
      row({ year: 2028, eventDate: "2028-03-04", card: { name: null, tagline: null, description: null, motto: null } }),
    ];
    const [merged] = mergeServerWalks(
      [{ ...quaresmaStatic, motto: "Lema do código" }],
      rows,
      Date.parse("2027-04-01T12:00:00-03:00")
    );
    expect(merged.next?.year).toBe(2028);
    expect(merged.name).toBe("Nome escrito");
    expect(merged.motto).toBeNull();
  });
});

describe("nextWalk", () => {
  const walk = (key: string, isoDate: string | null) =>
    ({ key, next: isoDate ? { isoDate } : null }) as unknown as WalkInfo;
  const walks = [walk("agosto", "2027-08-01"), walk("advento", null), walk("quaresma", "2027-03-06")];

  it("escolhe a data mais próxima, inclusive no próprio dia", () => {
    expect(nextWalk(walks, Date.parse("2026-12-28T12:00:00-03:00"))?.key).toBe("quaresma");
    expect(nextWalk(walks, Date.parse("2027-03-06T23:30:00-03:00"))?.key).toBe("quaresma");
  });

  it("depois da Quaresma o destaque passa para agosto, e some sem data por vir", () => {
    expect(nextWalk(walks, Date.parse("2027-03-07T08:00:00-03:00"))?.key).toBe("agosto");
    expect(nextWalk(walks, Date.parse("2027-08-02T08:00:00-03:00"))).toBeUndefined();
  });
});

it("a previsão de abertura some com a data marcada e não vale para outro ano", () => {
  const label = "Abertura das inscrições prevista para Maio/27";
  const agosto = (year: number, registration: unknown) =>
    ({ next: { year, registration }, registrationForecast: { year: 2027, label } }) as unknown as WalkInfo;
  expect(registrationForecast(agosto(2027, null))).toBe(label);
  expect(registrationForecast(agosto(2027, { opensAt: "x" }))).toBeNull();
  expect(registrationForecast(agosto(2028, null))).toBeNull();
});

it("openingLabel diz a hora da abertura, menos à meia-noite", () => {
  expect(openingLabel("2027-01-05T09:00:00-03:00")).toBe("05/01 às 09h");
  expect(openingLabel(Date.parse("2027-01-05T09:30:00-03:00"))).toBe("05/01 às 09h30");
  expect(openingLabel("2027-01-05T00:00:00-03:00")).toBe("05/01");
});
