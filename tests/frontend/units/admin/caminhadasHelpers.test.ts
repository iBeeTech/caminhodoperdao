import {
  brasiliaInputToIso,
  inputToCents,
  isoToBrasiliaInput,
  keepOrConvert,
  suggestAgostoDates,
} from "../../../../src/pages/Admin/Caminhadas/helpers";

describe("/admin/caminhadas", () => {
  it("regra de agosto: sábado para domingo no fim de semana mais próximo de 02/08", () => {
    expect(suggestAgostoDates(2027)).toEqual({ arrival: "2027-07-31", event: "2027-08-01" });
    // 02/08/2026 foi domingo: o próprio fim de semana.
    expect(suggestAgostoDates(2026)).toEqual({ arrival: "2026-08-01", event: "2026-08-02" });
    // 02/08/2028 é quarta: empate, fica o de antes.
    expect(suggestAgostoDates(2028)).toEqual({ arrival: "2028-07-29", event: "2028-07-30" });
    // 02/08/2029 é quinta: o sábado 04/08 está mais perto.
    expect(suggestAgostoDates(2029)).toEqual({ arrival: "2029-08-04", event: "2029-08-05" });
  });

  it("data e hora de Brasília vão e voltam sem mudar", () => {
    expect(isoToBrasiliaInput("2027-01-05T00:00:00-03:00")).toBe("2027-01-05T00:00");
    expect(isoToBrasiliaInput("2027-02-05T23:59:59-03:00")).toBe("2027-02-05T23:59");
    expect(brasiliaInputToIso("2027-01-05T00:00")).toBe("2027-01-05T00:00:00-03:00");
    expect(brasiliaInputToIso("")).toBeNull();
    expect(brasiliaInputToIso("2027-02-05T23:59", true)).toBe("2027-02-05T23:59:59-03:00");
  });

  it("salvar sem mexer na data não perde os segundos do encerramento", () => {
    const stored = "2027-02-05T23:59:59-03:00";
    expect(keepOrConvert("2027-02-05T23:59", stored, true)).toBe(stored);
    expect(keepOrConvert("2027-02-06T12:00", stored, true)).toBe("2027-02-06T12:00:59-03:00");
    expect(keepOrConvert("", stored, true)).toBeNull();
  });

  it("valor em reais vira centavos, e o ilegível é recusado", () => {
    expect(inputToCents("100")).toBe(10000);
    expect(inputToCents("99,90")).toBe(9990);
    expect(inputToCents("R$ 1.234,56")).toBe(123456);
    expect(inputToCents("99.9")).toBe(9990);
    expect(inputToCents("")).toBeNull();
    expect(inputToCents("abc")).toBeUndefined();
    expect(inputToCents("0")).toBeUndefined();
  });
});
