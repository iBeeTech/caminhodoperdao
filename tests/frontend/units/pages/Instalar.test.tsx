/**
 * @jest-environment-options {"url": "https://caminhodoperdao.com.br/instalar"}
 */
/**
 * Página /instalar: cada aparelho vê só a instrução que serve para ele.
 */

import React from "react";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Instalar from "../../../../src/pages/Instalar";
import { __resetInstallPromptForTests, captureInstallPrompt } from "../../../../src/utils/pwa/installPrompt";

jest.mock("../../../../src/components", () => ({ Header: () => null }));

const UA = {
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidSamsung:
    "Mozilla/5.0 (Linux; Android 13; SM-A325M) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  androidWhatsApp:
    "Mozilla/5.0 (Linux; Android 14; moto g54 5G Build/U1TDS34.94; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.25.78",
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneInstagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 361.0.0.30.85 (iPhone14,7; iOS 18_1; pt_BR)",
  windowsChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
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

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/instalar"]}>
      <Instalar />
    </MemoryRouter>
  );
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

describe("Página /instalar", () => {
  beforeEach(() => {
    __resetInstallPromptForTests();
    setStandalone(false);
    window.history.pushState({}, "", "/instalar");
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("iPhone com Safari: mostra os passos do Compartilhar", () => {
    setUserAgent(UA.iphoneSafari);
    renderPage();
    expect(screen.getByText(/Siga estes passos no iPhone/)).toBeInTheDocument();
    expect(screen.getByText("“Adicionar à Tela de Início”")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Instalar o app/ })).not.toBeInTheDocument();
  });

  it("iPhone com Safari: oferece baixar o atalho (perfil)", () => {
    setUserAgent(UA.iphoneSafari);
    renderPage();
    const link = screen.getByRole("link", { name: "Baixar o atalho do Caminho" });
    expect(link.getAttribute("href")).toBe("/iphone.mobileconfig");
    expect(screen.getByText(/Não verificado/)).toBeInTheDocument();
  });

  it("iPhone em outro navegador: não oferece o atalho (só o Safari abre perfil)", () => {
    setUserAgent(UA.iphoneSafari.replace("Version/18.1", "CriOS/131.0.6778.73"));
    renderPage();
    expect(screen.queryByRole("link", { name: "Baixar o atalho do Caminho" })).not.toBeInTheDocument();
  });

  it("Android: não oferece o atalho do iPhone", () => {
    setUserAgent(UA.androidChrome);
    renderPage();
    expect(screen.queryByRole("link", { name: "Baixar o atalho do Caminho" })).not.toBeInTheDocument();
  });

  it("WhatsApp no Android: avisa e oferece abrir no Chrome", () => {
    setUserAgent(UA.androidWhatsApp);
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Abra no Chrome primeiro");
    expect(screen.getByRole("alert")).toHaveTextContent("Você abriu pelo WhatsApp");
    const link = screen.getByRole("link", { name: "Abrir no Chrome" });
    expect(link.getAttribute("href")).toMatch(/^intent:\/\/.*package=com\.android\.chrome/);
  });

  it("Instagram no iPhone: manda abrir no Safari", () => {
    setUserAgent(UA.iphoneInstagram);
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Abra no Safari primeiro");
    expect(screen.queryByRole("link", { name: "Abrir no Chrome" })).not.toBeInTheDocument();
  });

  it("Android com Chrome e convite: botão grande de instalar", () => {
    setUserAgent(UA.androidChrome);
    captureInstallPrompt();
    window.dispatchEvent(fakePrompt());
    renderPage();
    expect(screen.getByRole("button", { name: /Instalar o app/ })).toBeInTheDocument();
  });

  it("Android sem convite: depois de esperar, mostra os passos pelo menu", () => {
    jest.useFakeTimers();
    setUserAgent(UA.androidChrome);
    captureInstallPrompt();
    renderPage();
    expect(screen.getByText("Um momento...")).toBeInTheDocument();
    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.getByText(/Siga estes passos no Chrome/)).toBeInTheDocument();
    expect(screen.getAllByText("“Instalar app”").length).toBeGreaterThan(0);
  });

  it("convite que chega depois dos passos: botão aparece em cima e os passos continuam", () => {
    jest.useFakeTimers();
    setUserAgent(UA.androidChrome);
    captureInstallPrompt();
    renderPage();
    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.getByText(/Siga estes passos no Chrome/)).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(fakePrompt());
    });
    expect(screen.getByRole("button", { name: /Instalar o app/ })).toBeInTheDocument();
    expect(screen.getByText(/Ou siga estes passos no Chrome/)).toBeInTheDocument();
  });

  it("Android que recusa a janela do Chrome: explica e mostra os passos pelo menu", async () => {
    setUserAgent(UA.androidChrome);
    captureInstallPrompt();
    window.dispatchEvent(fakePrompt("dismissed"));
    renderPage();
    await act(async () => {
      screen.getByRole("button", { name: /Instalar o app/ }).click();
    });
    expect(screen.getByText("Tudo bem. Se mudar de ideia, siga os passos abaixo.")).toBeInTheDocument();
    expect(screen.getByText(/Siga estes passos no Chrome/)).toBeInTheDocument();
  });

  it("Samsung Internet sem convite: manda abrir no Chrome", () => {
    jest.useFakeTimers();
    setUserAgent(UA.androidSamsung);
    captureInstallPrompt();
    renderPage();
    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.getByText("Instale pelo Chrome")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir no Chrome" }).getAttribute("href")).toMatch(/^intent:\/\//);
    expect(screen.queryByText(/Siga estes passos no Chrome/)).not.toBeInTheDocument();
  });

  it("computador: pede para abrir no celular", () => {
    setUserAgent(UA.windowsChrome);
    renderPage();
    expect(screen.getByText("Abra esta página no celular")).toBeInTheDocument();
  });

  it("já aberto como app: diz que está instalado e oferece abrir o site", () => {
    setUserAgent(UA.androidChrome);
    setStandalone(true);
    renderPage();
    expect(screen.getByText("O app já está instalado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir o site" })).toHaveAttribute("href", "/");
    expect(screen.queryByText("Instalar não é obrigatório")).not.toBeInTheDocument();
  });

  it("sempre lembra que instalar é opcional", () => {
    setUserAgent(UA.iphoneSafari);
    renderPage();
    expect(screen.getByText("Instalar não é obrigatório")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir o site" })).toHaveAttribute("href", "/");
  });
});
