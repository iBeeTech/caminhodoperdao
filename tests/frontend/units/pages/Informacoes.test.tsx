/** Aba Informações: só as três caminhadas e dois atalhos. */

import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { I18nextProvider } from "react-i18next";
import i18n from "../../../../src/i18n";
import { theme } from "../../../../src/styles/theme";

jest.mock("../../../../src/assets/cartaz-quaresma-2027.webp", () => "cartaz.webp", { virtual: true });
jest.mock("../../../../src/assets/logo.png", () => "logo.png", { virtual: true });
jest.mock("../../../../src/assets/warning.png", () => "warning.png", { virtual: true });
jest.mock("../../../../src/assets/schedule.png", () => "schedule.png", { virtual: true });
jest.mock("../../../../src/assets/bed.png", () => "bed.png", { virtual: true });
jest.mock("../../../../src/assets/walking.png", () => "walking.png", { virtual: true });
jest.mock("../../../../src/assets/info.png", () => "info.png", { virtual: true });
jest.mock("../../../../src/components", () => ({ Header: () => null }));
jest.mock("../../../../src/components/app/AppChrome", () => ({ TELA_CHEIA: "100vh" }));
jest.mock("../../../../src/components/analytics/TrackSection", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("../../../../src/components/molecules/WhatsappButton/WhatsappButton", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../../../../src/hooks/useWalks", () => ({
  useWalks: () => jest.requireActual("../../../../src/data/walks").WALKS,
}));

import Informacoes from "../../../../src/pages/Informacoes";

const show = (url: string, now = "2026-12-29T12:00:00-03:00") => {
  jest.spyOn(Date, "now").mockReturnValue(Date.parse(now));
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/informacoes" element={<Informacoes />} />
            <Route path="/perguntas" element={<p>tela das perguntas</p>} />
          </Routes>
        </MemoryRouter>
      </I18nextProvider>
    </ThemeProvider>
  );
};
const destaque = () => screen.getByText("Próxima caminhada").closest("details");

afterEach(() => jest.restoreAllMocks());

it("mostra as três caminhadas, com a Quaresma em destaque, e o atalho das perguntas", () => {
  show("/informacoes");
  // Só os títulos dos cartões: o cronograma fechado também tem títulos.
  const nomes = screen.getAllByRole("heading", { level: 3 }).filter(h => h.closest("summary"));
  expect(nomes.map(h => h.textContent)).toEqual([
    "1ª Caminhada Quaresmal", "Caminho do Perdão", "Caminhada do Advento",
  ]);
  expect(destaque()).toHaveTextContent("1ª Caminhada Quaresmal");
  expect(screen.getByRole("link", { name: /Perguntas frequentes/ })).toHaveAttribute("href", "/perguntas");
  expect(screen.queryByText("Depoimentos")).not.toBeInTheDocument();
});

it("depois da Quaresma o destaque passa para a Oficial", () => {
  show("/informacoes", "2027-03-07T00:00:01-03:00");
  expect(destaque()).toHaveTextContent("Caminhada Oficial");
});

it("link antigo das perguntas vai para a tela nova", () => {
  show("/informacoes#faq");
  expect(screen.getByText("tela das perguntas")).toBeInTheDocument();
});
