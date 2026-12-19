/**
 * O app do admin mora no endereço próprio admin.caminhodoperdao.com.br: lá a
 * página aponta para o manifesto e o ícone do admin; no site principal, os de
 * sempre (no mesmo endereço o Android achava que o /admin já era do app dos
 * peregrinos).
 */

import * as fs from "fs";
import * as path from "path";
import {
  APP_ADMIN,
  APP_SITE,
  aplicarAppDaPagina,
  appDaPagina,
  destinoForaDoAdmin,
  ehHostAdmin,
  ehRotaAdmin,
  enderecoDoAppAdmin,
  origemDoAdmin,
  origemDoSite,
} from "../../../../../src/utils/pwa/adminApp";

const PUBLIC = path.resolve(__dirname, "../../../../../public");

function montarHead(): void {
  document.head.innerHTML = `
    <meta name="theme-color" content="${APP_SITE.themeColor}" />
    <link rel="apple-touch-icon" href="${APP_SITE.appleIcon}" />
    <meta name="apple-mobile-web-app-title" content="${APP_SITE.appleTitle}" />
    <link rel="manifest" href="${APP_SITE.manifest}" crossorigin="use-credentials" />
  `;
}

const attr = (sel: string, a: string) => document.querySelector(sel)?.getAttribute(a);

function loc(url: string) {
  const u = new URL(url);
  return { protocol: u.protocol, hostname: u.hostname, port: u.port, pathname: u.pathname, search: u.search, hash: u.hash };
}

describe("adminApp", () => {
  it("só /admin e o que vem abaixo dele são telas do admin", () => {
    expect(ehRotaAdmin("/admin")).toBe(true);
    expect(ehRotaAdmin("/admin/credenciamento/qr")).toBe(true);
    expect(ehRotaAdmin("/administracao")).toBe(false);
    expect(ehRotaAdmin("/")).toBe(false);
  });

  it("reconhece o endereço do admin e escolhe o app pelo endereço", () => {
    expect(ehHostAdmin("admin.caminhodoperdao.com.br")).toBe(true);
    expect(ehHostAdmin("caminhodoperdao.com.br")).toBe(false);
    expect(ehHostAdmin("feat-app-admin.caminhadadoperdaodeassis.pages.dev")).toBe(false);
    expect(ehHostAdmin("admin.caminhadadoperdaodeassis.pages.dev")).toBe(false);
    expect(ehHostAdmin("admin.localhost")).toBe(true);
    expect(appDaPagina("admin.caminhodoperdao.com.br")).toBe(APP_ADMIN);
    expect(appDaPagina("caminhodoperdao.com.br")).toBe(APP_SITE);
  });

  it("links para os peregrinos saem do site principal, mesmo no endereço do admin", () => {
    expect(origemDoSite(loc("https://admin.caminhodoperdao.com.br/admin/convites"))).toBe("https://caminhodoperdao.com.br");
    expect(origemDoSite(loc("https://caminhodoperdao.com.br/admin"))).toBe("https://caminhodoperdao.com.br");
    expect(origemDoSite(loc("http://localhost:3000/admin"))).toBe("http://localhost:3000");
  });

  it("link de tela do admin (QR do credenciamento) usa o endereço do admin em produção", () => {
    expect(origemDoAdmin(loc("https://caminhodoperdao.com.br/meu-qr"))).toBe("https://admin.caminhodoperdao.com.br");
    expect(origemDoAdmin(loc("https://admin.caminhodoperdao.com.br/admin"))).toBe("https://admin.caminhodoperdao.com.br");
    expect(origemDoAdmin(loc("http://localhost:3000/meu-qr"))).toBe("http://localhost:3000");
  });

  it("o endereço do app do admin só existe em produção", () => {
    expect(enderecoDoAppAdmin(loc("https://caminhodoperdao.com.br/admin"))).toBe("https://admin.caminhodoperdao.com.br/admin");
    expect(enderecoDoAppAdmin(loc("http://localhost:3000/admin"))).toBeNull();
  });

  it("no endereço do admin, \"/\" vai para /admin e o resto volta ao site", () => {
    expect(destinoForaDoAdmin(loc("https://admin.caminhodoperdao.com.br/"))).toBe("/admin");
    expect(destinoForaDoAdmin(loc("https://admin.caminhodoperdao.com.br/?a=1#x"))).toBe("/admin?a=1#x");
    expect(destinoForaDoAdmin(loc("https://admin.caminhodoperdao.com.br/dashboard?x=1#a"))).toBe(
      "https://caminhodoperdao.com.br/dashboard?x=1#a"
    );
    expect(destinoForaDoAdmin(loc("https://admin.caminhodoperdao.com.br/admin/inscritos"))).toBeNull();
    expect(destinoForaDoAdmin(loc("https://caminhodoperdao.com.br/dashboard"))).toBeNull();
  });

  it("troca manifesto, ícone, nome e cor só no endereço do admin", () => {
    montarHead();
    aplicarAppDaPagina(document, "caminhodoperdao.com.br");
    expect(attr('link[rel="manifest"]', "href")).toBe("/manifest.json");

    aplicarAppDaPagina(document, "admin.caminhodoperdao.com.br");
    expect(attr('link[rel="manifest"]', "href")).toBe("/manifest-admin.json");
    expect(attr('link[rel="apple-touch-icon"]', "href")).toBe(APP_ADMIN.appleIcon);
    expect(attr('meta[name="apple-mobile-web-app-title"]', "content")).toBe(APP_ADMIN.appleTitle);
    expect(attr('meta[name="theme-color"]', "content")).toBe(APP_ADMIN.themeColor);
    // O crossorigin precisa continuar (previews atrás do Cloudflare Access).
    expect(attr('link[rel="manifest"]', "crossorigin")).toBe("use-credentials");
  });

  it("não regrava o manifesto quando ele já está certo (o Chrome baixaria de novo)", () => {
    montarHead();
    aplicarAppDaPagina(document, "admin.caminhodoperdao.com.br");
    const link = document.querySelector('link[rel="manifest"]') as HTMLLinkElement;
    const spy = jest.spyOn(link, "setAttribute");
    aplicarAppDaPagina(document, "admin.caminhodoperdao.com.br");
    expect(spy).not.toHaveBeenCalled();
  });

  it("o manifesto do admin é um app à parte, dentro de /admin, com ícones que existem", () => {
    const site = JSON.parse(fs.readFileSync(path.join(PUBLIC, "manifest.json"), "utf8"));
    const admin = JSON.parse(fs.readFileSync(path.join(PUBLIC, "manifest-admin.json"), "utf8"));
    expect(admin.id).not.toBe(site.id);
    expect(admin.scope).toBe("/admin");
    expect(ehRotaAdmin(new URL(admin.start_url, "https://x").pathname)).toBe(true);
    for (const atalho of admin.shortcuts) expect(ehRotaAdmin(atalho.url)).toBe(true);
    for (const icone of admin.icons) expect(fs.existsSync(path.join(PUBLIC, icone.src))).toBe(true);
    expect(fs.existsSync(path.join(PUBLIC, APP_ADMIN.appleIcon))).toBe(true);
  });

  it("o script do index.html usa os mesmos valores do app do admin", () => {
    const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
    expect(html).toContain(`%PUBLIC_URL%${APP_ADMIN.manifest}`);
    expect(html).toContain(`%PUBLIC_URL%${APP_ADMIN.appleIcon}`);
    expect(html).toContain(`"${APP_ADMIN.appleTitle}"`);
    expect(html).toContain(`"${APP_ADMIN.themeColor}"`);
    expect(html).toContain('host !== "admin.caminhodoperdao.com.br"');
  });
});
