/**
 * O atalho do iPhone (public/iphone.mobileconfig) é uma cópia do ícone e do
 * endereço do app. Se um dos dois mudar e ninguém rodar
 * `python3 -I scripts/gerar-perfil-iphone.py`, este teste avisa.
 */

import { readFileSync } from "fs";
import { join } from "path";

const PUBLIC = join(__dirname, "../../../../public");

function lerPerfil(): string {
  return readFileSync(join(PUBLIC, "iphone.mobileconfig"), "utf-8");
}

describe("Atalho do iPhone (perfil)", () => {
  it("tem o ícone atual do app", () => {
    const icone = readFileSync(join(PUBLIC, "icons/apple-touch-icon.png")).toString("base64");
    const perfil = lerPerfil().replace(/\s+/g, "");
    expect(perfil.includes(icone)).toBe(true);
  });

  it("abre o mesmo endereço que o app instalado, em tela cheia", () => {
    const manifesto = JSON.parse(readFileSync(join(PUBLIC, "manifest.json"), "utf-8"));
    const perfil = lerPerfil();
    expect(perfil).toContain(`<string>https://caminhodoperdao.com.br${manifesto.start_url}</string>`);
    expect(perfil).toMatch(/<key>FullScreen<\/key>\s*<true\/>/);
    expect(perfil).toContain("<string>com.apple.webClip.managed</string>");
  });
});
