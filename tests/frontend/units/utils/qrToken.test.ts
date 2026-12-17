/**
 * QR code de credenciamento: o que o leitor aceita como código de inscrição.
 *
 * O leitor dá a baixa assim que lê. Por isso ele precisa recusar com certeza
 * tudo o que não é QR de credenciamento — um PIX, um link qualquer — em vez de
 * mandar lixo para o servidor. A mesma regra vive em functions/_utils/checkin.ts.
 */

import { checkinQrUrl, parseCheckinToken } from "../../../../src/utils/checkin/qrToken";

const TOKEN = "0123456789abcdef0123456789abcdef";

describe("QR code de credenciamento", () => {
  it("monta a URL do leitor com o token", () => {
    expect(checkinQrUrl(TOKEN, "https://caminhodoperdao.com.br")).toBe(
      `https://caminhodoperdao.com.br/admin/credenciamento/qr?t=${TOKEN}`
    );
  });

  it("lê de volta o token da URL que ele mesmo gera", () => {
    expect(parseCheckinToken(checkinQrUrl(TOKEN, "https://exemplo.com"))).toBe(TOKEN);
  });

  it("aceita o token puro, em qualquer caixa", () => {
    expect(parseCheckinToken(TOKEN.toUpperCase())).toBe(TOKEN);
  });

  it("recusa PIX, link sem token, CPF e vazio", () => {
    expect(parseCheckinToken("00020126580014br.gov.bcb.pix0136abc")).toBeNull();
    expect(parseCheckinToken("https://exemplo.com/?t=curto")).toBeNull();
    expect(parseCheckinToken("123.456.789-09")).toBeNull();
    expect(parseCheckinToken("")).toBeNull();
    expect(parseCheckinToken(null)).toBeNull();
  });
});
