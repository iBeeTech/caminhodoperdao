/**
 * Perguntas frequentes: o que estava na janela "Antes de começar", com datas,
 * valor e prazo vindos da configuração do admin.
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import { ThemeProvider } from "styled-components";
import { theme } from "../../../../../src/styles/theme";
import i18n from "../../../../../src/i18n";
import { buildFaq } from "../../../../../src/components/molecules/Faq/faqItems";
import { FloatingWhatsapp } from "../../../../../src/components/molecules/WhatsappButton/WhatsappButton";
import type { WalkInfo } from "../../../../../src/data/walks";

jest.mock("../../../../../src/assets/cartaz-quaresma-2027.webp", () => "cartaz.webp", { virtual: true });
jest.mock("../../../../../src/assets/whatsapp.png", () => "whatsapp.png", { virtual: true });

const info = {
  walkLabel: "Caminhada Quaresmal",
  opensAt: Date.UTC(2027, 0, 5, 12),
  closesAt: Date.UTC(2027, 1, 6, 2, 59),
  isClosed: false,
  priceCents: 15000,
  spots: 130,
  paymentDeadlineHours: 48,
};
const quaresma = {
  next: { dateLabel: "6 de março de 2027", details: ["Credenciamento às 21h.", "Saída às 22h."] },
} as unknown as WalkInfo;

const t = i18n.getFixedT("pt-BR", "common");
const entries = (...args: [typeof info | null, WalkInfo | undefined]) =>
  buildFaq(t, ...args).flatMap(group => group.entries);

it("mostra datas, vagas, valor, prazo e horários da configuração", () => {
  const answer = (key: string) => entries(info, quaresma).find(e => e.key === key)?.answer;
  expect(answer("registrationWindow")).toContain("de 05/01 às 09h até 05/02. São 130 vagas");
  expect(answer("price")).toContain("R$ 150,00");
  expect(answer("paymentDeadline")).toContain("Até 48h");
  expect(answer("schedule")).toBe("Dia 6 de março de 2027. Credenciamento às 21h. Saída às 22h.");
});

it("sem resposta do servidor, omite datas e valor em vez de chutar", () => {
  const keys = entries(null, undefined).map(e => e.key);
  expect(keys).not.toEqual(expect.arrayContaining(["price"]));
  expect(keys).not.toEqual(expect.arrayContaining(["registrationWindow"]));
  expect(keys).not.toEqual(expect.arrayContaining(["schedule"]));
  expect(keys).toContain("registrationCancel");
});

it("nenhum texto ficou sem tradução ou com variável vazia", () => {
  for (const entry of entries(info, quaresma)) {
    expect(`${entry.question} ${entry.answer}`).not.toMatch(/faq\.|\{\{/);
  }
});

const renderAt = (path: string) =>
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={[path]}>
          <FloatingWhatsapp />
        </MemoryRouter>
      </I18nextProvider>
    </ThemeProvider>
  );

it("o botão do WhatsApp usa o link do rodízio e some nas telas da equipe", () => {
  const { unmount } = renderAt("/loja");
  expect(screen.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute(
    "href",
    expect.stringContaining("/api/whatsapp/next?redirect=1")
  );
  unmount();
  renderAt("/admin/inscritos");
  expect(screen.queryByRole("link")).toBeNull();
});
