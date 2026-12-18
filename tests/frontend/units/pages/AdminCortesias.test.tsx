/**
 * /admin/cortesias: o admin geral cria uma cortesia já paga e vê o QR na hora.
 */

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdminCortesias from "../../../../src/pages/Admin/Cortesias";

jest.mock("qrcode", () => ({
  __esModule: true,
  default: { toDataURL: jest.fn(async () => "data:image/png;base64,QR") },
}));

function jwt(sub: string): string {
  const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  return `${enc({ alg: "HS256" })}.${enc({ sub })}.assinatura`;
}

const realFetch = global.fetch;
let fetchMock: jest.Mock;

/** jsdom não tem Response: só o que a tela usa. */
function reply(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

beforeEach(() => {
  fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return reply(201, {
          name: "Frei Antônio",
          registrationNumber: "C-001-2027-Q",
          checkinToken: "0".repeat(32),
          equipe: false,
          emailQueued: true,
          capacity: { pilgrims: 1, pilgrimLimit: 130, staff: 0, staffLimit: 50, sleepers: 0, sleepLimit: 40 },
      });
    }
    return reply(200, { cortesias: [] });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  global.fetch = realFetch;
  localStorage.clear();
});

it("admin geral cria a cortesia e vê o QR para baixar", async () => {
  localStorage.setItem("admin_jwt", jwt("cassiotakarada7@gmail.com"));
  render(<AdminCortesias />);

  fireEvent.change(screen.getByLabelText("Nome completo"), { target: { value: "Frei Antônio" } });
  fireEvent.change(screen.getByLabelText("E-mail (opcional)"), { target: { value: "frei@exemplo.com" } });
  fireEvent.click(screen.getByText("Criar cortesia com QR"));

  expect(await screen.findByText("Cortesia de Frei Antônio criada.")).toBeInTheDocument();
  expect(screen.getByText("O e-mail com o QR está a caminho.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByAltText("QR code do credenciamento de Frei Antônio")).toBeInTheDocument());
  expect(screen.getByText("Baixar QR")).toHaveAttribute("download", "qr-C-001-2027-Q.png");

  const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === "POST")!;
  expect(JSON.parse(String(init.body))).toMatchObject({ name: "Frei Antônio", email: "frei@exemplo.com", equipe: false });
});

it("outro admin não vê o formulário", () => {
  localStorage.setItem("admin_jwt", jwt("outro@exemplo.com"));
  render(<AdminCortesias />);
  expect(screen.getByText("Só o admin geral cria cortesias.")).toBeInTheDocument();
  expect(screen.queryByText("Criar cortesia com QR")).not.toBeInTheDocument();
});
