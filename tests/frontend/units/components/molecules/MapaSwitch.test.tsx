import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("../../../../../src/pages/Peregrino/api", () => {
  class SessionExpiredError extends Error {}
  return {
    SessionExpiredError,
    fetchMapConsent: jest.fn(),
    saveMapConsent: jest.fn(),
    messageForError: () => "Algo deu errado. Tente de novo.",
  };
});

import * as api from "../../../../../src/pages/Peregrino/api";
import MapaSwitch, { esquecerUltimoConsentimento } from "../../../../../src/components/molecules/Header/MapaSwitch";

const fetchMock = api.fetchMapConsent as jest.Mock;
const saveMock = api.saveMapConsent as jest.Mock;

const consent = (showOnMap: boolean) => ({
  showOnMap,
  consentedAt: showOnMap ? 1 : null,
  city: "Franca",
  state: "SP",
  cityFound: true,
});

describe("MapaSwitch", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    saveMock.mockReset();
    esquecerUltimoConsentimento();
  });

  it("mostra o estado atual e liga com um clique", async () => {
    fetchMock.mockResolvedValue(consent(false));
    saveMock.mockResolvedValue(consent(true));
    render(<MapaSwitch onSessionExpired={jest.fn()} />);

    const sw = await screen.findByRole("menuitemcheckbox", { name: /minha cidade no mapa/i });
    await waitFor(() => expect(sw).toHaveAttribute("aria-disabled", "false"));
    expect(sw).toHaveAttribute("aria-checked", "false");

    await act(async () => {
      fireEvent.click(sw);
    });
    expect(saveMock).toHaveBeenCalledWith(true);
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(sw.textContent).toContain("Franca/SP");
  });

  it("avisa quem também aparece com foto, nome e medalhas", async () => {
    fetchMock.mockResolvedValue({ ...consent(true), showProfile: true });
    render(<MapaSwitch onSessionExpired={jest.fn()} />);
    const sw = await screen.findByRole("menuitemcheckbox", { name: /minha cidade no mapa/i });
    await waitFor(() => expect(sw.textContent).toContain("com sua foto, nome e medalhas"));
    expect(sw.textContent).not.toContain("sem seu nome");
  });

  it("não grava enquanto ainda está carregando", async () => {
    let resolve: (v: unknown) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise(r => (resolve = r)));
    render(<MapaSwitch onSessionExpired={jest.fn()} />);

    const sw = screen.getByRole("menuitemcheckbox");
    expect(sw).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(sw);
    expect(saveMock).not.toHaveBeenCalled();
    await act(async () => resolve(consent(false)));
  });

  it("sessão expirada ao abrir o menu não redireciona ninguém", async () => {
    fetchMock.mockRejectedValue(new (api.SessionExpiredError as unknown as new () => Error)());
    const onExpired = jest.fn();
    render(<MapaSwitch onSessionExpired={onExpired} />);
    const sw = screen.getByRole("menuitemcheckbox");
    await waitFor(() => expect(sw).toHaveAttribute("aria-disabled", "false"));
    expect(onExpired).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reabre já com o último valor visto", async () => {
    fetchMock.mockResolvedValue(consent(true));
    const { unmount } = render(<MapaSwitch onSessionExpired={jest.fn()} />);
    const sw = await screen.findByRole("menuitemcheckbox");
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "true"));
    unmount();
    fetchMock.mockReturnValue(new Promise(() => undefined));
    render(<MapaSwitch onSessionExpired={jest.fn()} />);
    expect(screen.getByRole("menuitemcheckbox")).toHaveAttribute("aria-checked", "true");
  });

  it("enquanto não sabe o valor, não diz que está desligado", () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    render(<MapaSwitch onSessionExpired={jest.fn()} />);
    expect(screen.getByRole("menuitemcheckbox")).toHaveAttribute("aria-checked", "mixed");
  });

  it("sessão expirada ao gravar manda para a entrada", async () => {
    fetchMock.mockResolvedValue(consent(false));
    saveMock.mockRejectedValue(new (api.SessionExpiredError as unknown as new () => Error)());
    const onExpired = jest.fn();
    render(<MapaSwitch onSessionExpired={onExpired} />);
    const sw = await screen.findByRole("menuitemcheckbox");
    await waitFor(() => expect(sw).toHaveAttribute("aria-disabled", "false"));
    await act(async () => {
      fireEvent.click(sw);
    });
    expect(onExpired).toHaveBeenCalled();
  });

  it("tenta carregar de novo com um toque se a primeira busca falhou", async () => {
    fetchMock.mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce(consent(true));
    render(<MapaSwitch onSessionExpired={jest.fn()} />);
    const sw = await screen.findByRole("menuitemcheckbox", { name: "Minha cidade no mapa" });
    await screen.findByRole("alert");
    await act(async () => {
      fireEvent.click(sw);
    });
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "true"));
    expect(saveMock).not.toHaveBeenCalled();
  });

  it("avisa o menu enquanto grava", async () => {
    fetchMock.mockResolvedValue(consent(false));
    let finish: (v: unknown) => void = () => undefined;
    saveMock.mockReturnValue(new Promise(r => (finish = r)));
    const onBusy = jest.fn();
    render(<MapaSwitch onSessionExpired={jest.fn()} onBusyChange={onBusy} />);
    const sw = await screen.findByRole("menuitemcheckbox");
    await waitFor(() => expect(sw).toHaveAttribute("aria-disabled", "false"));
    await act(async () => {
      fireEvent.click(sw);
    });
    expect(onBusy).toHaveBeenLastCalledWith(true);
    await act(async () => finish(consent(true)));
    expect(onBusy).toHaveBeenLastCalledWith(false);
  });

  it("mostra erro e mantém o estado se gravar falhar", async () => {
    fetchMock.mockResolvedValue(consent(true));
    saveMock.mockRejectedValue(new Error("boom"));
    render(<MapaSwitch onSessionExpired={jest.fn()} />);

    const sw = await screen.findByRole("menuitemcheckbox");
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "true"));
    await act(async () => {
      fireEvent.click(sw);
    });
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("alert").textContent).toMatch(/tente de novo/i);
  });
});
