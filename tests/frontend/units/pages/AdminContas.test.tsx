/** /admin/contas: marcar staff mexe também na inscrição da pessoa. */

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Contas from "../../../../src/pages/Admin/Contas";

const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const realFetch = global.fetch;
let account: Record<string, unknown>;
let change: string;
let fetchMock: jest.Mock;

beforeEach(() => {
  localStorage.setItem("admin_jwt", `${enc({})}.${enc({ sub: "cassiotakarada7@gmail.com" })}.x`);
  account = {
    id: "ana", email: "ana@exemplo.com", name: "Ana", is_staff: 0, is_admin: 0, email_confirmed_at: 1,
    registration_status: "PENDING", registration_is_staff: 0, registration_provider: "woovi",
  };
  fetchMock = jest.fn(async (_url: string, init?: RequestInit) => ({
    ok: true,
    status: 200,
    json: async () =>
      init?.method === "POST"
        ? { ...JSON.parse(String(init.body)), registrationChange: change, panelAccount: null }
        : { accounts: [account], editionLabel: "Caminhada Quaresmal 2027" },
  }));
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  global.fetch = realFetch;
  localStorage.clear();
  jest.restoreAllMocks();
});

const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

it("marca staff e conta o que aconteceu com a inscrição", async () => {
  change = "confirmed_free";
  render(<Contas />);
  expect(await screen.findByText(/inscrição de peregrino, aguardando pagamento/)).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Staff"));
  expect(await screen.findByRole("status")).toHaveTextContent("agora é de staff, gratuita");
  expect(JSON.parse(posts()[0][1].body)).toEqual({ userId: "ana", isStaff: true, isAdmin: false });
});

it("tirar o papel de quem tem inscrição gratuita pede confirmação", async () => {
  Object.assign(account, {
    is_staff: 1, registration_status: "PAID", registration_is_staff: 1, registration_provider: "cortesia",
  });
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
  render(<Contas />);
  fireEvent.click(await screen.findByLabelText("Staff"));
  expect(confirm).toHaveBeenCalled();
  expect(posts()).toHaveLength(0);
});

it("papel e inscrição desencontrados mostram o botão de ajustar", async () => {
  Object.assign(account, { is_staff: 1 });
  change = "payment_in_progress";
  render(<Contas />);
  fireEvent.click(await screen.findByText("Ajustar inscrição"));
  expect(await screen.findByRole("alert")).toHaveTextContent("o PIX não pôde ser apagado");
  await waitFor(() => expect(posts()).toHaveLength(1));
});
