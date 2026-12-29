/**
 * Criar conta (23/12/2026): livre mesmo com as inscrições encerradas, com o
 * campo "Confirmar senha" e o olhinho para mostrar a senha.
 */

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { theme } from "../../../../src/styles/theme";
import PeregrinoEntrar from "../../../../src/pages/Peregrino/Entrar";

// O jest daqui não transforma imagens; o logo não importa para estes testes.
jest.mock("../../../../src/assets/logo.png", () => "logo.png");

const realFetch = global.fetch;
let fetchMock: jest.Mock;
let enrollmentEnabled = 0;

function reply(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, statusText: "", json: async () => body };
}

/** Abre a tela e espera a leitura da chave de inscrições (o aviso azul). */
async function renderEntrar(path = "/entrar?cadastro=1") {
  window.history.pushState({}, "", path);
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <PeregrinoEntrar />
      </MemoryRouter>
    </ThemeProvider>
  );
  return screen.findByRole("status");
}

function signupCalls() {
  return fetchMock.mock.calls.filter(([url]) => String(url) === "/api/auth/signup");
}

beforeEach(() => {
  enrollmentEnabled = 0;
  fetchMock = jest.fn(async (url: string) => {
    if (String(url).startsWith("/api/feature-flags")) {
      return reply(200, { data: { id: "1", name: "enrollment", enabled: enrollmentEnabled } });
    }
    if (url === "/api/auth/signup") return reply(201, { created: true });
    return reply(404, {});
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  global.fetch = realFetch;
});

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { selector: "input" }), {
    target: { value },
  });
}

test("com as inscrições encerradas, o aviso não diz que não dá para criar conta", async () => {
  const aviso = await renderEntrar();
  expect(aviso.textContent).toMatch(/inscrições estão encerradas/);
  expect(aviso.textContent).toMatch(/pode criar sua conta/);
  expect(document.body.textContent).not.toMatch(/não dá para criar conta/);
});

test("criar conta com as inscrições encerradas chama o cadastro e vai para a confirmação", async () => {
  await renderEntrar();
  fill("E-mail", "joao@exemplo.com");
  fill("Senha", "senha-do-joao");
  fill("Confirmar senha", "senha-do-joao");
  fireEvent.click(screen.getByRole("checkbox", { name: /Termos de Uso/ }));
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
  await screen.findByText("Confirme seu e-mail");
  expect(signupCalls()).toHaveLength(1);
});

test("senhas diferentes: avisa e não manda o cadastro", async () => {
  await renderEntrar();
  fill("E-mail", "joao@exemplo.com");
  fill("Senha", "senha-do-joao");
  fill("Confirmar senha", "senha-do-jaao");
  fireEvent.click(screen.getByRole("checkbox", { name: /Termos de Uso/ }));
  expect(screen.getByText("As senhas não são iguais.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
  await waitFor(() =>
    expect(screen.getByText(/Digite a mesma senha nos dois campos/)).toBeTruthy()
  );
  expect(signupCalls()).toHaveLength(0);
});

test("o botão só libera com a confirmação preenchida e os termos aceitos", async () => {
  await renderEntrar();
  fill("E-mail", "joao@exemplo.com");
  fill("Senha", "senha-do-joao");
  const botao = screen.getByRole("button", { name: "Criar conta" }) as HTMLButtonElement;
  expect(botao.disabled).toBe(true);
  fill("Confirmar senha", "senha-do-joao");
  expect(botao.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: /Termos de Uso/ }));
  expect(botao.disabled).toBe(false);
});

test("o olhinho mostra e esconde a senha", async () => {
  await renderEntrar();
  const senha = screen.getByLabelText("Senha", { selector: "input" }) as HTMLInputElement;
  expect(senha.type).toBe("password");
  const [olhinho] = screen.getAllByRole("button", { name: "Mostrar senha" });
  fireEvent.click(olhinho);
  expect(senha.type).toBe("text");
  expect(olhinho.getAttribute("aria-label")).toBe("Ocultar senha");
  fireEvent.click(olhinho);
  expect(senha.type).toBe("password");
});

test("cada campo do cadastro tem o seu olhinho, e o login também", async () => {
  await renderEntrar();
  expect(screen.getAllByRole("button", { name: "Mostrar senha" })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: /Já tenho conta/ }));
  expect(screen.getAllByRole("button", { name: "Mostrar senha" })).toHaveLength(1);
  expect(screen.queryByLabelText("Confirmar senha", { selector: "input" })).toBeNull();
});
