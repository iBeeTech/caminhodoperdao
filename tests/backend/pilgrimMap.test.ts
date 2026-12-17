import { describe, it, expect } from "vitest";

import { aggregatePilgrims, locateCity, normalizeCityName } from "../../functions/_utils/pilgrimMap";

describe("normalizeCityName", () => {
  it("ignora acento, caixa e pontuação", () => {
    expect(normalizeCityName("  São João d'Aliança ")).toBe("sao joao d alianca");
  });
});

describe("locateCity", () => {
  it("acha a cidade pelo nome e UF, em qualquer grafia", () => {
    expect(locateCity("franca", "sp")?.city).toBe("Franca");
    expect(locateCity("UBERLANDIA", "MG")?.city).toBe("Uberlândia");
  });

  it("não acha cidade no estado errado", () => {
    expect(locateCity("Franca", "MG")).toBeNull();
  });
});

describe("aggregatePilgrims", () => {
  it("soma por cidade e não devolve nada além de cidade, estado e contagem", () => {
    const mapa = aggregatePilgrims([
      { city: "Franca", state: "SP" },
      { city: "franca", state: "sp" },
      { city: "Uberlândia", state: "MG" },
    ]);
    expect(mapa.total).toBe(3);
    expect(mapa.cities).toBe(2);
    expect(mapa.points[0]).toMatchObject({ city: "Franca", state: "SP", count: 2, approximate: false });
    expect(Object.keys(mapa.points[0]).sort()).toEqual(
      ["approximate", "city", "count", "lat", "lng", "state"].sort()
    );
  });

  it("cidade que não casa vira 'Outras cidades' no centro do estado", () => {
    const mapa = aggregatePilgrims([{ city: "Rua das Flores 123", state: "SP" }]);
    expect(mapa.points).toHaveLength(1);
    expect(mapa.points[0]).toMatchObject({ city: "Outras cidades", state: "SP", approximate: true });
  });

  it("descarta linha sem estado válido", () => {
    expect(aggregatePilgrims([{ city: "Franca", state: "" }, { city: "Franca", state: "XX" }]).total).toBe(0);
  });
});
