/**
 * Cópia do QR guardada no celular do peregrino (/meu-qr sem sinal).
 *
 * O que estes testes protegem:
 * - a cópia é de UMA conta: "Sair" apaga, e outra pessoa entrando no mesmo
 *   celular também — senão o QR de uma pessoa aparece para a outra;
 * - sessão vencida NÃO apaga: o token dura 30 dias e o login fecha com as
 *   inscrições, então perder a sessão no dia da caminhada não pode levar o QR.
 */

import { clearMyQr, readMyQr, saveMyQr } from "../../../../src/utils/checkin/myQrCache";
import {
  clearUserToken,
  emailFromUserToken,
  setUserToken,
  signOutUser,
} from "../../../../src/utils/auth/userSession";

/** JWT só com o payload que importa aqui (a assinatura não é conferida no front). */
function fakeToken(email: string): string {
  // UTF-8 como o servidor (TextEncoder), em base64url.
  const json = JSON.stringify({ email, exp: 4_000_000_000 });
  const binary = encodeURIComponent(json).replace(/%([0-9A-F]{2})/g, (_, h) =>
    String.fromCharCode(parseInt(h, 16))
  );
  const payload = btoa(binary)
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `header.${payload}.assinatura`;
}

const QR = {
  email: "maria@exemplo.com",
  token: "0123456789abcdef0123456789abcdef",
  name: "Maria de Souza",
  registrationNumber: "001-2027-Q",
  walk: "quaresma",
  walkLabel: "Caminhada Quaresmal",
  eventYear: 2027,
  savedAt: 1_800_000_000_000,
  imageDataUrl: "data:image/png;base64,AAAA",
};

describe("cópia do QR no celular", () => {
  beforeEach(() => localStorage.clear());

  it("guarda e lê de volta", () => {
    saveMyQr(QR);
    expect(readMyQr()).toEqual(QR);
  });

  it("sem cópia, com lixo ou sem dono, devolve null", () => {
    expect(readMyQr()).toBeNull();
    localStorage.setItem("meu_qr_v1", "{quebrado");
    expect(readMyQr()).toBeNull();
    localStorage.setItem("meu_qr_v1", JSON.stringify({ ...QR, email: undefined }));
    expect(readMyQr()).toBeNull();
  });

  it("lê o e-mail do token, em minúsculas", () => {
    expect(emailFromUserToken(fakeToken("Maria@Exemplo.com"))).toBe("maria@exemplo.com");
    expect(emailFromUserToken(fakeToken("josé@exemplo.com"))).toBe("josé@exemplo.com");
    expect(emailFromUserToken("lixo")).toBeNull();
    expect(emailFromUserToken(null)).toBeNull();
  });

  it("Sair apaga a cópia", () => {
    setUserToken(fakeToken(QR.email));
    saveMyQr(QR);
    signOutUser();
    expect(readMyQr()).toBeNull();
    expect(localStorage.getItem("peregrino_jwt")).toBeNull();
  });

  it("sessão vencida (clearUserToken) mantém a cópia", () => {
    setUserToken(fakeToken(QR.email));
    saveMyQr(QR);
    clearUserToken();
    expect(readMyQr()).toEqual(QR);
  });

  it("outra pessoa entrando no celular apaga a cópia; a mesma pessoa, não", () => {
    saveMyQr(QR);
    setUserToken(fakeToken(QR.email));
    expect(readMyQr()).toEqual(QR);

    setUserToken(fakeToken("joao@exemplo.com"));
    expect(readMyQr()).toBeNull();
  });

  it("clearMyQr apaga só a cópia do QR", () => {
    setUserToken(fakeToken(QR.email));
    saveMyQr(QR);
    clearMyQr();
    expect(readMyQr()).toBeNull();
    expect(localStorage.getItem("peregrino_jwt")).not.toBeNull();
  });
});
