/**
 * Aviso "Antes de começar" da home: os itens batem com o que está no ar
 * (dependentes, QR do credenciamento, prazo do PIX vindo do admin).
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import { ThemeProvider } from "styled-components";
import { theme } from "../../../../../src/styles/theme";
import i18n from "../../../../../src/i18n";
import InfoModal from "../../../../../src/components/molecules/InfoModal/InfoModal";

function renderModal() {
  return render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={["/"]}>
          <InfoModal />
        </MemoryRouter>
      </I18nextProvider>
    </ThemeProvider>
  );
}

const originalFetch = (global as any).fetch;

afterEach(() => {
  (global as any).fetch = originalFetch;
});

beforeEach(() => {
  (global as any).fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      walkLabel: "Caminhada Quaresmal",
      opensAt: Date.UTC(2027, 0, 5, 3),
      closesAt: Date.UTC(2027, 1, 6, 2, 59),
      isClosed: false,
      spots: 130,
      paymentDeadlineHours: 48,
    }),
  });
});

it("diz que dá para inscrever outras pessoas, cada uma com o seu PIX", async () => {
  renderModal();
  expect(await screen.findByText(/você também inscreve outras pessoas/)).toBeInTheDocument();
  expect(screen.getByText(/cada uma com o seu PIX/)).toBeInTheDocument();
});

it("usa o prazo do PIX e as datas da configuração do admin", async () => {
  renderModal();
  expect(await screen.findByText("Pague o PIX em até 48h")).toBeInTheDocument();
  expect(screen.getByText("Inscrições de 05/01 a 05/02")).toBeInTheDocument();
  expect(screen.getByText("Caminhada Quaresmal: 130 vagas.")).toBeInTheDocument();
});

it("avisa do e-mail de confirmação com o QR e aponta o QR no site", async () => {
  renderModal();
  await screen.findByText("Pague o PIX em até 48h");
  expect(screen.getByText("Confirmação por e-mail")).toBeInTheDocument();
  expect(screen.getByText(/e-mail com o número da inscrição e o QR code/)).toBeInTheDocument();
  expect(screen.getByText("QR code para o credenciamento")).toBeInTheDocument();
  expect(screen.getByText(/toque na sua foto.*"Ver meu QR Code"/)).toBeInTheDocument();
});
