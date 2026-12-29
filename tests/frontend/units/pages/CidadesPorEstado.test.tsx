import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { theme } from "../../../../src/styles/theme";
import CidadesPorEstado from "../../../../src/pages/Peregrinos/CidadesPorEstado";
import { agruparPorEstado } from "../../../../src/pages/Peregrinos/agruparCidades";

const ponto = (city: string, state: string, count = 1, approximate = false) => ({
  city, state, count, approximate, lat: 0, lng: 0,
});
const PONTOS = [
  ponto("", "SP", 2, true), ponto("São Paulo", "SP", 4), ponto("Franca", "SP", 15),
  ponto("Águas Claras", "SP"), ponto("Uberaba", "MG", 3), ponto("Brasília", "DF"),
];
const nomes = (busca = "") =>
  agruparPorEstado(PONTOS, busca).map(g => [g.nome, g.total, ...g.pontos.map(p => p.city || "*")]);

it("ordena estados e cidades por nome, com acento no lugar certo e 'outras' no fim", () => {
  expect(nomes()).toEqual([
    ["Distrito Federal", 1, "Brasília"],
    ["Minas Gerais", 3, "Uberaba"],
    ["São Paulo", 22, "Águas Claras", "Franca", "São Paulo", "*"],
  ]);
});

it("busca por cidade ou estado, sem precisar de acento", () => {
  expect(nomes("aguas")).toEqual([["São Paulo", 1, "Águas Claras"]]);
  expect(nomes("minas")).toEqual([["Minas Gerais", 3, "Uberaba"]]);
  expect(nomes("mg")).toEqual([["Minas Gerais", 3, "Uberaba"]]);
  expect(nomes("xyz")).toEqual([]);
});

const show = (pontos: typeof PONTOS, onAbrir = jest.fn()) => {
  const { container } = render(
    <ThemeProvider theme={theme}>
      <CidadesPorEstado pontos={pontos} temFoto={c => c === "SP|Franca"} onAbrir={onAbrir} />
    </ThemeProvider>
  );
  return { onAbrir, abertos: () => container.querySelectorAll("details[open]").length };
};

it("poucas cidades: tudo aberto, sem busca; só cidade com foto abre", () => {
  const { onAbrir, abertos } = show(PONTOS);
  expect(abertos()).toBe(3);
  expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Franca/ }));
  expect(onAbrir).toHaveBeenCalledWith("SP|Franca");
  expect(screen.getAllByRole("button")).toHaveLength(1);
});

it("muitas cidades: estados fechados e a busca abre o que achou", () => {
  const { abertos } = show([...PONTOS, ...Array.from({ length: 100 }, (_, i) => ponto(`Cidade ${i}`, "BA"))]);
  expect(abertos()).toBe(0);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "uberaba" } });
  expect(abertos()).toBe(1);
  expect(screen.queryByText("Bahia")).not.toBeInTheDocument();
});
