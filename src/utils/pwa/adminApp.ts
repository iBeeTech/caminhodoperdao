/**
 * O admin tem um app instalável só dele, separado do app dos peregrinos: ícone
 * verde com "ADMIN", nome próprio e que abre direto em /admin. Quem abre ainda
 * precisa entrar com o login de admin; o app é só o atalho.
 *
 * Por que um endereço próprio (admin.caminhodoperdao.com.br): o app dos
 * peregrinos cobre o site inteiro (escopo "/"), e o Android considera que
 * qualquer endereço do mesmo site já pertence a ele. Com o admin em
 * caminhodoperdao.com.br/admin, o Chrome dizia "este app já está instalado" e
 * abria o app dos peregrinos (19/12/2026). Num endereço próprio são dois sites
 * para o celular, então dá para ter os dois ícones.
 *
 * O endereço do admin é o mesmo projeto do Cloudflare Pages (mesmo código,
 * mesma API, mesmo banco), só com outro nome. Nele:
 *  - a página aponta para /manifest-admin.json, o ícone do iPhone do admin, o
 *    nome "Admin CdP" e a cor verde;
 *  - "/" vai para /admin, e qualquer tela que não é do admin volta para o
 *    site principal (o endereço do admin não serve o site dos peregrinos).
 *
 * A troca é feita em dois lugares:
 *  - no public/index.html, por um script curto antes do app carregar (é nessa
 *    hora que o Chrome decide se oferece a instalação, e é nela que o
 *    redirecionamento evita piscar a tela errada);
 *  - aqui, quando o roteador muda de tela sem recarregar. Quem chama é o
 *    componente src/components/app/ManifestDaRota.tsx, montado no App.
 *
 * No site principal, /admin continua funcionando no navegador como sempre,
 * com o manifesto do site.
 */

export interface AppDaRota {
  manifest: string;
  appleIcon: string;
  appleTitle: string;
  themeColor: string;
}

export const APP_SITE: AppDaRota = {
  manifest: "/manifest.json",
  appleIcon: "/icons/apple-touch-icon.png",
  appleTitle: "Caminho do Perdão",
  themeColor: "#1d2c5e",
};

export const APP_ADMIN: AppDaRota = {
  manifest: "/manifest-admin.json",
  appleIcon: "/icons/admin-apple-touch-icon.png",
  appleTitle: "Admin CdP",
  themeColor: "#14532d",
};

const PREFIXO_HOST_ADMIN = "admin.";

/** O site principal no ar. O admin fica em admin. + este. */
export const HOST_SITE_PRODUCAO = "caminhodoperdao.com.br";

/** /admin e tudo abaixo dele. "/administracao" (se um dia existir) não conta. */
export function ehRotaAdmin(pathname: string): boolean {
  return /^\/admin(\/|$)/.test(pathname);
}

/** Endereço próprio do admin em produção. */
export const HOST_ADMIN_PRODUCAO = PREFIXO_HOST_ADMIN + HOST_SITE_PRODUCAO;

/**
 * A página está aberta no endereço próprio do admin? Só o de produção e, para
 * testar no computador, admin.localhost. Um preview do Pages de um branch
 * chamado "admin" (admin.….pages.dev) não conta.
 */
export function ehHostAdmin(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === HOST_ADMIN_PRODUCAO || host === "admin.localhost";
}

type LocalLike = Pick<Location, "protocol" | "hostname" | "port">;

function origem(loc: LocalLike, hostname: string): string {
  return `${loc.protocol}//${hostname}${loc.port ? `:${loc.port}` : ""}`;
}

/**
 * Origem do site dos peregrinos. Links que o admin gera para os outros
 * (convite, link da equipe, QR da cortesia) usam esta, e não a do admin.
 */
export function origemDoSite(loc: LocalLike = window.location): string {
  const host = ehHostAdmin(loc.hostname) ? loc.hostname.slice(PREFIXO_HOST_ADMIN.length) : loc.hostname;
  return origem(loc, host);
}

/** Endereço do app do admin para quem está no site principal (só em produção). */
export function enderecoDoAppAdmin(loc: LocalLike = window.location): string | null {
  if (loc.hostname.toLowerCase() !== HOST_SITE_PRODUCAO) return null;
  return `${origem(loc, HOST_ADMIN_PRODUCAO)}/admin`;
}

/**
 * Origem para links que abrem telas do admin (o QR do credenciamento lido pela
 * câmera comum): em produção, o endereço do admin, onde a equipe está logada no
 * app do admin; fora de produção, o próprio endereço.
 */
export function origemDoAdmin(loc: LocalLike = window.location): string {
  const host = loc.hostname.toLowerCase();
  if (host === HOST_SITE_PRODUCAO || host === HOST_ADMIN_PRODUCAO) return origem(loc, HOST_ADMIN_PRODUCAO);
  return origem(loc, loc.hostname);
}

export function appDaPagina(hostname: string): AppDaRota {
  return ehHostAdmin(hostname) ? APP_ADMIN : APP_SITE;
}

/**
 * Para onde mandar quem está no endereço do admin numa tela que não é do
 * admin: "/" vai para /admin; o resto volta para o site principal. null quando
 * fica onde está.
 */
export function destinoForaDoAdmin(
  loc: LocalLike & Pick<Location, "pathname" | "search" | "hash">
): string | null {
  if (!ehHostAdmin(loc.hostname) || ehRotaAdmin(loc.pathname)) return null;
  if (loc.pathname === "/" || loc.pathname === "") return `/admin${loc.search}${loc.hash}`;
  return `${origemDoSite(loc)}${loc.pathname}${loc.search}${loc.hash}`;
}

function trocarAtributo(doc: Document, seletor: string, atributo: string, valor: string): void {
  const el = doc.querySelector(seletor);
  // Só mexe se mudou: trocar o href do manifesto, mesmo para o mesmo valor,
  // faz o Chrome baixar e avaliar o manifesto de novo.
  if (el && el.getAttribute(atributo) !== valor) el.setAttribute(atributo, valor);
}

/** Aponta manifesto, ícone do iPhone, nome e cor da barra para o app do endereço. */
export function aplicarAppDaPagina(doc: Document, hostname: string): void {
  const app = appDaPagina(hostname);
  trocarAtributo(doc, 'link[rel="manifest"]', "href", app.manifest);
  trocarAtributo(doc, 'link[rel="apple-touch-icon"]', "href", app.appleIcon);
  trocarAtributo(doc, 'meta[name="apple-mobile-web-app-title"]', "content", app.appleTitle);
  trocarAtributo(doc, 'meta[name="theme-color"]', "content", app.themeColor);
}
