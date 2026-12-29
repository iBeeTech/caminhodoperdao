/** Os três cartões: ordem fixa, destaque na próxima e cronograma em painel. */

import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { I18nextProvider } from "react-i18next";
import i18n from "../../../../../src/i18n";
import { theme } from "../../../../../src/styles/theme";

jest.mock("../../../../../src/assets/cartaz-quaresma-2027.webp", () => "cartaz.webp", { virtual: true });
jest.mock("../../../../../src/assets/logo.png", () => "logo.png", { virtual: true });
jest.mock("../../../../../src/assets/warning.png", () => "warning.png", { virtual: true });
jest.mock("../../../../../src/assets/schedule.png", () => "schedule.png", { virtual: true });
jest.mock("../../../../../src/assets/bed.png", () => "bed.png", { virtual: true });
jest.mock("../../../../../src/assets/walking.png", () => "walking.png", { virtual: true });
jest.mock("../../../../../src/assets/info.png", () => "info.png", { virtual: true });
jest.mock("../../../../../src/components/analytics/TrackSection", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("../../../../../src/components/molecules/WhatsappButton/WhatsappButton", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../../../../../src/hooks/useWalks", () => ({
  useWalks: () => jest.requireActual("../../../../../src/data/walks").WALKS,
}));

import WalksSection from "../../../../../src/pages/Landing/View/components/Walks/WalksSection";

const show = (now: string) => {
  jest.spyOn(Date, "now").mockReturnValue(Date.parse(now));
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <WalksSection />
      </I18nextProvider>
    </ThemeProvider>
  );
};
const highlighted = () =>
  within(screen.getByText("Próxima caminhada").closest("li")!).getByRole("heading", { level: 3 }).textContent;

afterEach(() => jest.restoreAllMocks());

it("ordem Quaresma, Oficial e Advento, com a Quaresma em destaque até o dia dela", () => {
  show("2027-03-06T23:30:00-03:00");
  expect(screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual([
    "1ª Caminhada Quaresmal", "Caminho do Perdão", "Caminhada do Advento",
  ]);
  expect(highlighted()).toBe("1ª Caminhada Quaresmal");
});

it("em 07/03 o destaque passa sozinho para a Oficial, sem mudar a ordem", () => {
  show("2027-03-07T00:00:01-03:00");
  expect(highlighted()).toBe("Caminho do Perdão");
  expect(screen.getAllByRole("heading", { level: 3 })[0].textContent).toBe("1ª Caminhada Quaresmal");
});

it("o cronograma abre num painel, um por vez, e o do Advento fica desabilitado", () => {
  show("2026-12-28T12:00:00-03:00");
  const [quaresma, agosto, advento] = screen.getAllByRole("button", { name: /Ver o cronograma/ });
  expect(advento).toBeDisabled();
  fireEvent.click(quaresma);
  expect(screen.getByRole("heading", { name: "Cronograma: Caminhada Quaresmal" })).toBeInTheDocument();
  fireEvent.click(agosto);
  expect(screen.getByRole("heading", { name: "Cronograma: Caminho do Perdão" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Cronograma: Caminhada Quaresmal" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(screen.queryByText(/^Cronograma: /)).not.toBeInTheDocument();
});
