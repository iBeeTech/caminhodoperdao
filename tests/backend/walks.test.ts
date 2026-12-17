/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  getCurrentEdition,
  getEventWalk,
  getHistoryYear,
} from "../../functions/_utils/eventYear";
import { getRegistrationWindow } from "../../functions/_utils/registrationWindow";
import { formatRegistrationNumber } from "../../functions/_utils/registrationNumber";
import { getCheckoutMode, registrationPriceCents } from "../../functions/_utils/checkout";
import { getCardGateway, isCardProvider } from "../../functions/_utils/cardGateway";

/**
 * Três caminhadas por ano (17/12/2026): a edição vira (ano, caminhada), a
 * inscrição ganha data de fim e o checkout passa a ser escolhido por env.
 */

describe("edição = ano + caminhada", () => {
  it("lê EVENT_WALK e cai em agosto sem a env ou com valor inválido", () => {
    expect(getEventWalk({ EVENT_WALK: "quaresma" })).toBe("quaresma");
    expect(getEventWalk({ EVENT_WALK: " Advento " })).toBe("advento");
    expect(getEventWalk({})).toBe("agosto");
    expect(getEventWalk({ EVENT_WALK: "pascoa" })).toBe("agosto");
    expect(getCurrentEdition({ EVENT_YEAR: "2027", EVENT_WALK: "quaresma" })).toEqual({
      year: 2027,
      walk: "quaresma",
    });
  });

  it("o histórico (estrada e medalhas) conta só agostos que já podem ter acontecido", () => {
    // Quaresma de 2027 acontece em março: o último agosto possível é 2026.
    expect(getHistoryYear({ EVENT_YEAR: "2027", EVENT_WALK: "quaresma" })).toBe(2026);
    expect(getHistoryYear({ EVENT_YEAR: "2027", EVENT_WALK: "agosto" })).toBe(2027);
    expect(getHistoryYear({ EVENT_YEAR: "2027", EVENT_WALK: "advento" })).toBe(2027);
  });
});

describe("janela de inscrição com data de fim", () => {
  afterEach(() => vi.useRealTimers());

  const quaresma = {
    REGISTRATION_OPEN_AT: "2027-01-05T00:00:00-03:00",
    REGISTRATION_CLOSE_AT: "2027-02-05T23:59:59-03:00",
  };

  it("fechada antes de 05/01, aberta no meio, encerrada depois de 05/02", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-04T12:00:00-03:00"));
    expect(getRegistrationWindow(quaresma)).toMatchObject({ isOpen: false, isClosed: false });

    vi.setSystemTime(new Date("2027-01-20T12:00:00-03:00"));
    expect(getRegistrationWindow(quaresma)).toMatchObject({ isOpen: true, isClosed: false });

    vi.setSystemTime(new Date("2027-02-06T00:00:01-03:00"));
    expect(getRegistrationWindow(quaresma)).toMatchObject({ isOpen: false, isClosed: true });
  });

  it("a chave de teste antecipa a abertura, mas não reabre depois do fim", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-02-10T12:00:00-03:00"));
    expect(
      getRegistrationWindow({ ...quaresma, REGISTRATION_FORCE_OPEN: "true" })
    ).toMatchObject({ isOpen: false, isClosed: true });
  });

  it("data de fim ilegível não encerra a inscrição por engano", () => {
    const window = getRegistrationWindow({
      REGISTRATION_OPEN_AT: "2020-01-01T00:00:00-03:00",
      REGISTRATION_CLOSE_AT: "amanhã",
    });
    expect(window.closesAt).toBeNull();
    expect(window.isOpen).toBe(true);
  });
});

describe("número da inscrição por edição", () => {
  it("agosto mantém o formato antigo; Quaresma e Advento ganham sufixo", () => {
    expect(formatRegistrationNumber(1, 2027, "agosto")).toBe("001-2027");
    expect(formatRegistrationNumber(12, 2027, "quaresma")).toBe("012-2027-Q");
    expect(formatRegistrationNumber(130, 2027, "advento")).toBe("130-2027-A");
  });
});

describe("checkout escolhido por env", () => {
  it("PIX da Woovi é o padrão; 'cartao' liga o gateway de cartão", () => {
    expect(getCheckoutMode({})).toBe("woovi");
    expect(getCheckoutMode({ PAYMENT_CHECKOUT: "woovi" })).toBe("woovi");
    expect(getCheckoutMode({ PAYMENT_CHECKOUT: "cartao" })).toBe("cartao");
    expect(getCheckoutMode({ PAYMENT_CHECKOUT: "qualquer-coisa" })).toBe("woovi");
  });

  it("sem REGISTRATION_COST não há valor — nada de cobrar R$ 10 em silêncio", () => {
    const DB = {} as D1Database;
    expect(registrationPriceCents({ DB }, false)).toBeNull();
    expect(registrationPriceCents({ DB, REGISTRATION_COST: "150" }, false)).toBe(15000);
    expect(
      registrationPriceCents({ DB, REGISTRATION_COST: "150", REGISTRATION_COST_MONASTERY: "200" }, true)
    ).toBe(20000);
  });

  it("enquanto o gateway do cartão não tem adaptador, não há gateway", () => {
    expect(getCardGateway({})).toBeNull();
    expect(getCardGateway({ CARD_GATEWAY: "desconhecido" })).toBeNull();
    expect(isCardProvider("cartao-acme")).toBe(true);
    expect(isCardProvider("woovi")).toBe(false);
  });
});
