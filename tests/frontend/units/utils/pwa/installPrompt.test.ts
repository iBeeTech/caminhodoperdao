/**
 * O convite de instalação do Chrome chega uma vez, cedo. Ele precisa ficar
 * guardado até a pessoa tocar no botão, e só pode ser usado uma vez.
 */

import {
  __resetInstallPromptForTests,
  captureInstallPrompt,
  getInstallPromptState,
  promptInstall,
  subscribeInstallPrompt,
} from "../../../../../src/utils/pwa/installPrompt";

function fakePrompt(outcome: "accepted" | "dismissed") {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
    prompt: jest.Mock;
    userChoice: Promise<{ outcome: string }>;
  };
  event.prompt = jest.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

describe("installPrompt", () => {
  beforeEach(() => {
    __resetInstallPromptForTests();
    window.history.pushState({}, "", "/");
  });

  it("sem convite, não oferece o botão", async () => {
    captureInstallPrompt();
    expect(getInstallPromptState()).toEqual({ canPrompt: false, capturedPath: null, installed: false, installedPath: null });
    await expect(promptInstall()).resolves.toBe("unavailable");
  });

  it("guarda o convite e avisa quem está ouvindo", () => {
    captureInstallPrompt();
    const listener = jest.fn();
    subscribeInstallPrompt(listener);
    window.dispatchEvent(fakePrompt("accepted"));
    expect(listener).toHaveBeenCalled();
    expect(getInstallPromptState().canPrompt).toBe(true);
  });

  it("só segura o aviso do próprio Chrome na página /instalar", () => {
    captureInstallPrompt();
    const fora = fakePrompt("accepted");
    window.dispatchEvent(fora);
    expect(fora.defaultPrevented).toBe(false);

    window.history.pushState({}, "", "/instalar");
    const dentro = fakePrompt("accepted");
    window.dispatchEvent(dentro);
    expect(dentro.defaultPrevented).toBe(true);
  });

  it("aceito: marca como instalado e não deixa usar o convite de novo", async () => {
    captureInstallPrompt();
    const event = fakePrompt("accepted");
    window.dispatchEvent(event);
    await expect(promptInstall()).resolves.toBe("accepted");
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(getInstallPromptState()).toEqual({ canPrompt: false, capturedPath: null, installed: true, installedPath: "/" });
    await expect(promptInstall()).resolves.toBe("unavailable");
  });

  it("recusado: some o botão, sem marcar instalado", async () => {
    captureInstallPrompt();
    window.dispatchEvent(fakePrompt("dismissed"));
    await expect(promptInstall()).resolves.toBe("dismissed");
    expect(getInstallPromptState()).toEqual({ canPrompt: false, capturedPath: null, installed: false, installedPath: null });
  });

  it("appinstalled marca como instalado", () => {
    captureInstallPrompt();
    window.dispatchEvent(fakePrompt("accepted"));
    window.dispatchEvent(new Event("appinstalled"));
    expect(getInstallPromptState()).toEqual({ canPrompt: false, capturedPath: null, installed: true, installedPath: "/" });
  });

  it("se o Chrome falhar ao abrir a janela, cai nos passos pelo menu", async () => {
    captureInstallPrompt();
    const event = fakePrompt("accepted");
    event.prompt.mockRejectedValue(new Error("NotAllowedError"));
    window.dispatchEvent(event);
    await expect(promptInstall()).resolves.toBe("unavailable");
    expect(getInstallPromptState().canPrompt).toBe(false);
  });

  it("guarda a tela em que o convite chegou (app do admin x app dos peregrinos)", () => {
    captureInstallPrompt();
    window.history.pushState({}, "", "/admin/inscritos");
    window.dispatchEvent(fakePrompt("accepted"));
    expect(getInstallPromptState().capturedPath).toBe("/admin/inscritos");

    window.history.pushState({}, "", "/dashboard");
    window.dispatchEvent(fakePrompt("accepted"));
    expect(getInstallPromptState().capturedPath).toBe("/dashboard");
  });

  it("guarda de que tela saiu a instalação, para cada app saber se foi ele", async () => {
    captureInstallPrompt();
    window.history.pushState({}, "", "/admin");
    window.dispatchEvent(fakePrompt("accepted"));
    window.history.pushState({}, "", "/instalar");
    await expect(promptInstall()).resolves.toBe("accepted");
    expect(getInstallPromptState().installedPath).toBe("/admin");
  });
});
