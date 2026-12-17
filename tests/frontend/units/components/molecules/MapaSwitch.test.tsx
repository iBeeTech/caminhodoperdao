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
import MapaSwitch from "../../../../../src/components/molecules/Header/MapaSwitch";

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

  it("avisa a tela quando a sessão expirou", async () => {
    fetchMock.mockRejectedValue(new (api.SessionExpiredError as unknown as new () => Error)());
    const onExpired = jest.fn();
    render(<MapaSwitch onSessionExpired={onExpired} />);
    await waitFor(() => expect(onExpired).toHaveBeenCalled());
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
