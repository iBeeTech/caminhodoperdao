/**
 * @jest-environment-options {"url": "https://caminhodoperdao.com.br/admin"}
 */
/**
 * No site principal o Android acha que o /admin já é do app dos peregrinos, então
 * o cartão do painel leva para o endereço próprio do admin em vez de instalar.
 */

import React from "react";
import { act, render, screen } from "@testing-library/react";
import InstalarAppAdmin from "../../../../src/pages/Admin/Painel/InstalarAppAdmin";
import { __resetInstallPromptForTests, captureInstallPrompt } from "../../../../src/utils/pwa/installPrompt";

const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

function setStandalone(on: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (q: string) => ({
      matches: on && q === "(display-mode: standalone)",
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

describe("InstalarAppAdmin no site principal", () => {
  beforeEach(() => {
    __resetInstallPromptForTests();
    window.localStorage.clear();
    Object.defineProperty(window.navigator, "userAgent", { value: ANDROID, configurable: true });
    captureInstallPrompt();
  });

  it("leva para admin.caminhodoperdao.com.br, sem botão de instalar aqui", () => {
    setStandalone(false);
    const convite = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: jest.fn(),
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    act(() => {
      window.dispatchEvent(convite);
    });
    render(<InstalarAppAdmin />);
    const link = screen.getByRole("link", { name: "Abrir o endereço do admin" });
    expect(link.getAttribute("href")).toBe("https://admin.caminhodoperdao.com.br/admin");
    expect(screen.queryByRole("button", { name: "Instalar o app do admin" })).not.toBeInTheDocument();
  });

  it("dentro do app dos peregrinos também mostra o caminho", () => {
    setStandalone(true);
    render(<InstalarAppAdmin />);
    expect(screen.getByRole("link", { name: "Abrir o endereço do admin" })).toBeInTheDocument();
  });
});
