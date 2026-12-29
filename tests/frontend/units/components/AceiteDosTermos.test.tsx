/** Tela de aceite: bloqueia só quem entrou e não aceitou; estatística é opcional. */

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { theme } from "../../../../src/styles/theme";
import { canTrackAnalytics, hasStoredConsent } from "../../../../src/utils/consent";

const mockRequest = jest.fn();
jest.mock("../../../../src/pages/Peregrino/api", () => ({
  authorizedRequest: (...args: unknown[]) => mockRequest(...args),
}));
const mockSession = jest.fn();
jest.mock("../../../../src/utils/auth/useUserSession", () => ({ useUserSession: () => mockSession() }));

import AceiteDosTermos from "../../../../src/components/legal/AceiteDosTermos";

const show = (url = "/dashboard") =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={[url]}>
        <AceiteDosTermos />
      </MemoryRouter>
    </ThemeProvider>
  );

beforeEach(() => {
  localStorage.clear();
  mockRequest.mockReset();
  mockSession.mockReturnValue({ isLoggedIn: true, email: "a@b.c" });
});

it("só continua com o aceite marcado; a estatística começa desmarcada", async () => {
  mockRequest.mockResolvedValueOnce({ accepted: false }).mockResolvedValueOnce({ accepted: true });
  show();
  const botao = await screen.findByRole("button", { name: "Aceitar e continuar" });
  const [termos, estatistica] = screen.getAllByRole("checkbox");
  expect(botao).toBeDisabled();
  expect(estatistica).not.toBeChecked();
  fireEvent.click(termos);
  fireEvent.click(botao);
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mockRequest).toHaveBeenLastCalledWith("/api/me/termos", expect.objectContaining({ method: "POST" }));
  expect(hasStoredConsent()).toBe(true);
  expect(canTrackAnalytics()).toBe(false);
});

it("falha do servidor não tranca a pessoa para fora", async () => {
  mockRequest.mockRejectedValue(new Error("internal_error"));
  show();
  await waitFor(() => expect(mockRequest).toHaveBeenCalled());
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it.each(["/meu-qr", "/termos", "/privacidade", "/admin/contas"])("não aparece em %s", url => {
  show(url);
  expect(mockRequest).not.toHaveBeenCalled();
});

it("não aparece para quem não entrou", () => {
  mockSession.mockReturnValue({ isLoggedIn: false, email: null });
  show();
  expect(mockRequest).not.toHaveBeenCalled();
});
