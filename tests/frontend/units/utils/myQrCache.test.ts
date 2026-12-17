/**
 * Cópia do QR guardada no celular do peregrino (/meu-qr sem sinal).
 *
 * O que estes testes protegem: a cópia existe para abrir na fila do mosteiro,
 * mas é de UMA conta. Sair da conta tem de apagá-la, senão o QR de uma pessoa
 * aparece para quem usar o mesmo celular depois.
 */

import { clearMyQr, readMyQr, saveMyQr } from "../../../../src/utils/checkin/myQrCache";
import { clearUserToken, setUserToken } from "../../../../src/utils/auth/userSession";

const QR = {
  token: "0123456789abcdef0123456789abcdef",
  name: "Maria de Souza",
  registrationNumber: "001-2027-Q",
  walk: "quaresma",
  walkLabel: "Caminhada Quaresmal",
  eventYear: 2027,
  savedAt: 1_800_000_000_000,
};

describe("cópia do QR no celular", () => {
  beforeEach(() => localStorage.clear());

  it("guarda e lê de volta", () => {
    saveMyQr(QR);
    expect(readMyQr()).toEqual(QR);
  });

  it("sem cópia, ou com lixo guardado, devolve null", () => {
    expect(readMyQr()).toBeNull();
    localStorage.setItem("meu_qr_v1", "{quebrado");
    expect(readMyQr()).toBeNull();
  });

  it("sair da conta apaga a cópia", () => {
    setUserToken("token-de-teste");
    saveMyQr(QR);
    clearUserToken();
    expect(readMyQr()).toBeNull();
  });

  it("clearMyQr apaga só a cópia do QR", () => {
    setUserToken("token-de-teste");
    saveMyQr(QR);
    clearMyQr();
    expect(readMyQr()).toBeNull();
    expect(localStorage.getItem("peregrino_jwt")).toBe("token-de-teste");
  });
});
