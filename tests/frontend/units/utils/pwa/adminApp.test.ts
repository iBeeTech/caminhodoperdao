/**
 * O admin tem app instalável próprio: nas telas de /admin a página aponta para
 * outro manifesto e outro ícone do iPhone; no resto do site, os de sempre.
 */

import * as fs from "fs";
import * as path from "path";
import {
  APP_ADMIN,
  APP_SITE,
  abertoPeloAppAdmin,
  aplicarAppDaRota,
  appDaRota,
  ehRotaAdmin,
  guardarPrimeiraRota,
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

describe("adminApp", () => {
  it("só /admin e o que vem abaixo dele contam como admin", () => {
    expect(ehRotaAdmin("/admin")).toBe(true);
    expect(ehRotaAdmin("/admin/")).toBe(true);
    expect(ehRotaAdmin("/admin/credenciamento/qr")).toBe(true);
    expect(ehRotaAdmin("/administracao")).toBe(false);
    expect(ehRotaAdmin("/")).toBe(false);
    expect(ehRotaAdmin("/dashboard")).toBe(false);
    expect(appDaRota("/admin/inscritos")).toBe(APP_ADMIN);
    expect(appDaRota("/meu-qr")).toBe(APP_SITE);
  });

  it("troca manifesto, ícone, nome e cor ao entrar no admin e desfaz ao sair", () => {
    montarHead();
    aplicarAppDaRota(document, "/admin");
    expect(attr('link[rel="manifest"]', "href")).toBe("/manifest-admin.json");
    expect(attr('link[rel="apple-touch-icon"]', "href")).toBe(APP_ADMIN.appleIcon);
    expect(attr('meta[name="apple-mobile-web-app-title"]', "content")).toBe(APP_ADMIN.appleTitle);
    expect(attr('meta[name="theme-color"]', "content")).toBe(APP_ADMIN.themeColor);
    // O crossorigin precisa continuar (previews atrás do Cloudflare Access).
    expect(attr('link[rel="manifest"]', "crossorigin")).toBe("use-credentials");

    aplicarAppDaRota(document, "/dashboard");
    expect(attr('link[rel="manifest"]', "href")).toBe("/manifest.json");
    expect(attr('link[rel="apple-touch-icon"]', "href")).toBe(APP_SITE.appleIcon);
    expect(attr('meta[name="theme-color"]', "content")).toBe(APP_SITE.themeColor);
  });

  it("não regrava o manifesto quando ele já está certo (o Chrome baixaria de novo)", () => {
    montarHead();
    aplicarAppDaRota(document, "/admin");
    const link = document.querySelector('link[rel="manifest"]') as HTMLLinkElement;
    const spy = jest.spyOn(link, "setAttribute");
    aplicarAppDaRota(document, "/admin/inscritos");
    expect(spy).not.toHaveBeenCalled();
  });

  it("os dois manifestos são apps diferentes e o do admin fica dentro de /admin", () => {
    const site = JSON.parse(fs.readFileSync(path.join(PUBLIC, "manifest.json"), "utf8"));
    const admin = JSON.parse(fs.readFileSync(path.join(PUBLIC, "manifest-admin.json"), "utf8"));
    expect(admin.id).not.toBe(site.id);
    expect(admin.scope).toBe("/admin");
    expect(ehRotaAdmin(new URL(admin.start_url, "https://x").pathname)).toBe(true);
    for (const atalho of admin.shortcuts) {
      expect(ehRotaAdmin(atalho.url)).toBe(true);
    }
    for (const icone of admin.icons) {
      expect(fs.existsSync(path.join(PUBLIC, icone.src))).toBe(true);
    }
    expect(fs.existsSync(path.join(PUBLIC, APP_ADMIN.appleIcon))).toBe(true);
  });

  it("o script do index.html usa os mesmos valores do app do admin", () => {
    const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
    expect(html).toContain(`%PUBLIC_URL%${APP_ADMIN.manifest}`);
    expect(html).toContain(`%PUBLIC_URL%${APP_ADMIN.appleIcon}`);
    expect(html).toContain(`"${APP_ADMIN.appleTitle}"`);
    expect(html).toContain(`"${APP_ADMIN.themeColor}"`);
  });

  it("sabe se a janela do app instalado começou no admin", () => {
    window.sessionStorage.clear();
    window.history.pushState({}, "", "/admin?utm_source=pwa-admin");
    guardarPrimeiraRota();
    window.history.pushState({}, "", "/admin/inscritos");
    guardarPrimeiraRota();
    expect(abertoPeloAppAdmin()).toBe(true);

    window.sessionStorage.clear();
    window.history.pushState({}, "", "/");
    guardarPrimeiraRota();
    window.history.pushState({}, "", "/admin");
    expect(abertoPeloAppAdmin()).toBe(false);
  });
});
