import { describe, it, expect } from "vitest";

import {
  MAX_LINHAS_POR_PEDIDO,
  MAX_QTD_POR_LINHA,
  isShopImageKey,
  normalizeCart,
  reaisParaCentavos,
  slugify,
} from "../../functions/_utils/shop";

describe("normalizeCart", () => {
  it("soma a mesma variação mandada duas vezes", () => {
    expect(
      normalizeCart([
        { variantId: "v1", qty: 1 },
        { variantId: "v2", qty: 2 },
        { variantId: "v1", qty: 3 },
      ])
    ).toEqual([
      { variantId: "v1", qty: 4 },
      { variantId: "v2", qty: 2 },
    ]);
  });

  it("recusa carrinho vazio, quantidade inválida ou id estranho", () => {
    expect(normalizeCart([])).toBeNull();
    expect(normalizeCart("x")).toBeNull();
    expect(normalizeCart([{ variantId: "v1", qty: 0 }])).toBeNull();
    expect(normalizeCart([{ variantId: "v1", qty: 1.5 }])).toBeNull();
    expect(normalizeCart([{ variantId: "v1; DROP", qty: 1 }])).toBeNull();
  });

  it("recusa acima dos tetos", () => {
    expect(normalizeCart([{ variantId: "v1", qty: MAX_QTD_POR_LINHA + 1 }])).toBeNull();
    const muitas = Array.from({ length: MAX_LINHAS_POR_PEDIDO + 1 }, (_, i) => ({
      variantId: `v${i}`,
      qty: 1,
    }));
    expect(normalizeCart(muitas)).toBeNull();
  });
});

describe("reaisParaCentavos", () => {
  it("aceita vírgula, ponto e número", () => {
    expect(reaisParaCentavos("45")).toBe(4500);
    expect(reaisParaCentavos("45,90")).toBe(4590);
    expect(reaisParaCentavos("45.90")).toBe(4590);
    expect(reaisParaCentavos(12.5)).toBe(1250);
  });

  it("recusa zero, negativo e texto", () => {
    expect(reaisParaCentavos("0")).toBeNull();
    expect(reaisParaCentavos("-3")).toBeNull();
    expect(reaisParaCentavos("abc")).toBeNull();
    expect(reaisParaCentavos("")).toBeNull();
  });
});

describe("slugify", () => {
  it("tira acento e espaço", () => {
    expect(slugify("Camiseta Peregrino 2027")).toBe("camiseta-peregrino-2027");
    expect(slugify("Terço de São Francisco!")).toBe("terco-de-sao-francisco");
  });
});

describe("isShopImageKey", () => {
  it("só abre chaves da loja", () => {
    expect(isShopImageKey("loja/abc-123-1700000000000.jpg")).toBe(true);
    expect(isShopImageKey("originais/2026/foto.jpg")).toBe(false);
    expect(isShopImageKey("loja/../originais/x.jpg")).toBe(false);
  });
});
