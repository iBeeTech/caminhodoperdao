/**
 * /staff com código (pedido de 18/12/2026): sem o código certo, a tela só
 * pede o código; com ele (do link ?c= ou digitado), abre o cadastro e manda
 * o código em toda chamada.
 */

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { I18nextProvider } from "react-i18next";
import i18n from "../../../../src/i18n";
import { theme } from "../../../../src/styles/theme";
import Staff from "../../../../src/pages/Staff";

const realFetch = global.fetch;
let fetchMock: jest.Mock;
let validCode = "ABCD2345";

function reply(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, clone() { return this; } };
}

function renderStaff(path = "/staff") {
  window.history.pushState({}, "", path);
  return render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <Staff />
        </MemoryRouter>
      </I18nextProvider>
    </ThemeProvider>
  );
}

beforeEach(() => {
  sessionStorage.clear();
  validCode = "ABCD2345";
  fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
    const code = (init?.headers as Record<string, string> | undefined)?.["X-Staff-Code"];
    return code === validCode ? reply(200, { ok: true }) : reply(403, { error: "invalid_staff_code" });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  global.fetch = realFetch;
});

it("sem código, só pede o código", () => {
  renderStaff();
  expect(screen.getByText("Código da equipe")).toBeInTheDocument();
  expect(screen.queryByText(/Quero me inscrever|inscrição de staff/i)).not.toBeInTheDocument();
});

it("código digitado certo abre o cadastro", async () => {
  renderStaff();
  fireEvent.change(screen.getByLabelText(/Código/), { target: { value: "abcd2345" } });
  fireEvent.click(screen.getByText("Continuar"));
  await waitFor(() => expect(screen.queryByText("Código da equipe")).not.toBeInTheDocument());
  expect(fetchMock).toHaveBeenCalledWith("/api/staff/check", { headers: { "X-Staff-Code": "ABCD2345" } });
  expect(sessionStorage.getItem("staff_code")).toBe("ABCD2345");
});

it("código errado mostra o aviso e continua pedindo", async () => {
  renderStaff();
  fireEvent.change(screen.getByLabelText(/Código/), { target: { value: "ERRADO22" } });
  fireEvent.click(screen.getByText("Continuar"));
  expect(await screen.findByText("Código inválido. Confira o link que a organização mandou.")).toBeInTheDocument();
  expect(screen.getByText("Código da equipe")).toBeInTheDocument();
});

it("link com ?c= confere sozinho e abre o cadastro", async () => {
  renderStaff("/staff?c=ABCD2345");
  await waitFor(() => expect(screen.queryByText("Código da equipe")).not.toBeInTheDocument());
});
