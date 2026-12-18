/**
 * @jest-environment-options {"url": "https://caminhodoperdao.com.br/admin"}
 */
/**
 * Cartão "Instale o app do admin" no painel: cada aparelho vê só o caminho que
 * serve, e o botão do Chrome só aparece quando o convite é do app do admin.
 */

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import InstalarAppAdmin from "../../../../src/pages/Admin/Painel/InstalarAppAdmin";
import { __resetInstallPromptForTests, captureInstallPrompt } from "../../../../src/utils/pwa/installPrompt";

const UA = {
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
};

function setUserAgent(ua: string) {
  Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
}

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

function fakePrompt(outcome: "accepted" | "dismissed" = "accepted") {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
    prompt: jest.Mock;
    userChoice: Promise<{ outcome: string }>;
  };
  event.prompt = jest.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

describe("InstalarAppAdmin", () => {
  beforeEach(() => {
    __resetInstallPromptForTests();
    setStandalone(false);
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.pushState({}, "", "/admin");
    captureInstallPrompt();
  });

  it("já aberto como app: não mostra nada", () => {
    setStandalone(true);
    setUserAgent(UA.androidChrome);
    const { container } = render(<InstalarAppAdmin />);
    expect(container).toBeEmptyDOMElement();
  });

  it("no app dos peregrinos: explica que é preciso abrir /admin no navegador", () => {
    setStandalone(true);
    setUserAgent(UA.androidChrome);
    window.sessionStorage.setItem("cpd_primeira_rota", "/");
    render(<InstalarAppAdmin />);
    expect(screen.getByText(/Você está no app dos peregrinos/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Instalar o app do admin/ })).not.toBeInTheDocument();
  });

  it("instalação que saiu de fora do admin não vira \"pronto\" no cartão", () => {
    setUserAgent(UA.androidChrome);
    window.history.pushState({}, "", "/instalar");
    act(() => {
      window.dispatchEvent(fakePrompt());
      window.dispatchEvent(new Event("appinstalled"));
    });
    window.history.pushState({}, "", "/admin");
    render(<InstalarAppAdmin />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("Instalar app")).toBeInTheDocument();
  });

  it("iPhone: passos do Compartilhar, sem botão", () => {
    setUserAgent(UA.iphoneSafari);
    render(<InstalarAppAdmin />);
    expect(screen.getByText("Adicionar à Tela de Início")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Instalar o app do admin/ })).not.toBeInTheDocument();
  });

  it("Android sem convite: passos pelo menu do Chrome", () => {
    setUserAgent(UA.androidChrome);
    render(<InstalarAppAdmin />);
    expect(screen.getByText("Instalar app")).toBeInTheDocument();
  });

  it("convite chegado no admin: botão instala na hora", async () => {
    setUserAgent(UA.androidChrome);
    const convite = fakePrompt("accepted");
    act(() => {
      window.dispatchEvent(convite);
    });
    render(<InstalarAppAdmin />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Instalar o app do admin" }));
    });
    expect(convite.prompt).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Procure o ícone verde ADMIN");
  });

  it("convite chegado fora do admin (app dos peregrinos): sem botão", () => {
    setUserAgent(UA.androidChrome);
    window.history.pushState({}, "", "/dashboard");
    act(() => {
      window.dispatchEvent(fakePrompt());
    });
    window.history.pushState({}, "", "/admin");
    render(<InstalarAppAdmin />);
    expect(screen.queryByRole("button", { name: "Instalar o app do admin" })).not.toBeInTheDocument();
    expect(screen.getByText("Instalar app")).toBeInTheDocument();
  });

  it("esconder vira uma linha que reabre os passos", () => {
    setUserAgent(UA.androidChrome);
    const { unmount } = render(<InstalarAppAdmin />);
    fireEvent.click(screen.getByRole("button", { name: "Esconder" }));
    expect(screen.queryByText("Instalar app")).not.toBeInTheDocument();
    unmount();
    render(<InstalarAppAdmin />);
    fireEvent.click(screen.getByRole("button", { name: /Como instalar o app do admin/ }));
    expect(screen.getByText("Instalar app")).toBeInTheDocument();
  });
});
