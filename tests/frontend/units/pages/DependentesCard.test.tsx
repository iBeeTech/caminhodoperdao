/**
 * "Inscrever outras pessoas" (dependentes, migration 046): o cartão do Meu
 * Caminho onde quem tem conta inscreve a mãe, os avós etc.
 */

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DependentesCard from "../../../../src/pages/Peregrino/components/DependentesCard";
import * as api from "../../../../src/pages/Peregrino/dependentesApi";

jest.mock("../../../../src/pages/Peregrino/components/CredencialQr", () => ({
  __esModule: true,
  default: ({ personName }: { personName?: string }) => <div>QR de {personName}</div>,
}));
jest.mock("../../../../src/hooks/useAddressByCep", () => ({
  useAddressByCep: () => ({ fetchAddress: async () => null, loading: false, error: null }),
}));
jest.mock("../../../../src/pages/Peregrino/dependentesApi", () => {
  const actual = jest.requireActual("../../../../src/pages/Peregrino/dependentesApi");
  return {
    ...actual,
    fetchDependents: jest.fn(),
    registerDependents: jest.fn(),
    createDependent: jest.fn(),
  };
});

const mocked = api as jest.Mocked<typeof api>;

function person(over: Partial<api.Dependent>): api.Dependent {
  return {
    ...api.EMPTY_DEPENDENT,
    id: "d1",
    name: "Ana Avó",
    dateOfBirth: "1945-05-05",
    cpfMasked: "123.***.***-09",
    age: 81,
    isMinor: false,
    registration: null,
    ...over,
  };
}

function data(over: Partial<api.MyDependents> = {}): api.MyDependents {
  return {
    eventYear: 2027,
    walk: "quaresma",
    walkLabel: "Caminhada Quaresmal",
    opensAt: 0,
    closesAt: null,
    isOpen: true,
    isClosed: false,
    spotsLeft: 50,
    monasteryOffered: false,
    priceCents: 8000,
    monasteryPriceCents: null,
    maxDependents: 10,
    owner: { hasAddress: true, hasPhone: true, name: "Maria Titular" },
    dependents: [
      person({}),
      person({ id: "d2", name: "José Avô", age: 15, isMinor: true }),
      person({
        id: "d3",
        name: "Rita Tia",
        registration: {
          id: "r3",
          status: "PAID",
          registrationNumber: "004-2027-Q",
          sleepAtMonastery: false,
          createdAt: "",
          paidAt: "",
          payment: null,
          checkinToken: "a".repeat(32),
          transfer: null,
        },
      }),
    ],
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

it("lista as pessoas, marca menor de idade e mostra o QR de quem já está paga", async () => {
  mocked.fetchDependents.mockResolvedValue(data());
  render(<DependentesCard onSessionExpired={jest.fn()} />);

  // Aparece na lista e na caixinha da inscrição.
  expect((await screen.findAllByText("Ana Avó")).length).toBe(2);
  expect(screen.getByText("menor de idade")).toBeInTheDocument();
  expect(screen.getByText("QR de Rita Tia")).toBeInTheDocument();
  expect(screen.getByText(/004-2027-Q/)).toBeInTheDocument();
});

it("inscreve só quem foi marcado, e só depois das duas declarações", async () => {
  mocked.fetchDependents.mockResolvedValue(data());
  mocked.registerDependents.mockResolvedValue({
    results: [{ dependentId: "d1", name: "Ana Avó", ok: true, payment: null, paymentError: null }],
  });
  render(<DependentesCard onSessionExpired={jest.fn()} />);
  await screen.findByText("Fazer a inscrição");

  // Quem já tem inscrição ativa não aparece para marcar de novo.
  const checkboxes = screen.getAllByRole("checkbox");
  expect(screen.queryByLabelText("Rita Tia")).not.toBeInTheDocument();

  fireEvent.click(screen.getByLabelText("Ana Avó"));
  expect(screen.getByText(/R\$\s*80,00/)).toBeInTheDocument();

  const submit = screen.getByRole("button", { name: "Inscrever" });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/termo de responsabilidade/));
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/Tenho autorização de cada pessoa/));
  expect(submit).toBeEnabled();
  expect(checkboxes.length).toBeGreaterThan(2);

  await act(async () => {
    fireEvent.click(submit);
  });
  await waitFor(() =>
    expect(mocked.registerDependents).toHaveBeenCalledWith({
      people: [{ dependentId: "d1", sleepAtMonastery: false }],
      acceptsTerms: true,
      confirmsAuthorization: true,
    })
  );
  expect(await screen.findByText(/Ana Avó: vaga reservada/)).toBeInTheDocument();
});

it("antes da abertura deixa cadastrar, mas não inscrever", async () => {
  mocked.fetchDependents.mockResolvedValue(data({ isOpen: false, opensAt: Date.UTC(2027, 0, 5, 3) }));
  render(<DependentesCard onSessionExpired={jest.fn()} />);
  expect(await screen.findByText(/As inscrições abrem em/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Inscrever" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "+ Cadastrar uma pessoa" })).toBeInTheDocument();
});

it("o cadastro só sai com a declaração de autorização", async () => {
  mocked.fetchDependents.mockResolvedValue(data({ dependents: [] }));
  render(<DependentesCard onSessionExpired={jest.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "+ Cadastrar uma pessoa" }));

  const save = screen.getByRole("button", { name: "Cadastrar" });
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/Declaro que tenho autorização desta pessoa/));
  expect(save).toBeEnabled();
});
