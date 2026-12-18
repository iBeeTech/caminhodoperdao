/**
 * O admin tem um app instalável só dele (pedido de 18/12/2026), separado do
 * app dos peregrinos: ícone verde com "ADMIN", nome próprio e que abre direto
 * em /admin. Quem abre ainda precisa entrar com o login de admin; o app é só o
 * atalho.
 *
 * Como funciona: o navegador instala o app do manifesto que a página aponta
 * no momento. Nas telas de /admin a página aponta para /manifest-admin.json
 * (escopo /admin); no resto do site, para /manifest.json (escopo /). Os dois
 * têm `id` diferentes, então o celular trata como dois apps e os dois podem
 * ficar instalados juntos.
 *
 * A troca é feita em dois lugares:
 *  - no public/index.html, por um script curto antes do app carregar, para a
 *    primeira visita já abrir com o manifesto certo (é nela que o Chrome
 *    decide se oferece a instalação);
 *  - aqui (aplicarAppDaRota), quando o roteador muda de tela sem recarregar
 *    (do site para o admin e de volta). Quem chama é o componente
 *    src/components/app/ManifestDaRota.tsx, montado no App.
 *
 * O iPhone não usa o manifesto para o ícone: usa o apple-touch-icon e o
 * apple-mobile-web-app-title da página aberta na hora do "Adicionar à Tela de
 * Início". Por isso eles também trocam.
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

/** /admin e tudo abaixo dele. "/administracao" (se um dia existir) não conta. */
export function ehRotaAdmin(pathname: string): boolean {
  return /^\/admin(\/|$)/.test(pathname);
}

export function appDaRota(pathname: string): AppDaRota {
  return ehRotaAdmin(pathname) ? APP_ADMIN : APP_SITE;
}

function trocarAtributo(doc: Document, seletor: string, atributo: string, valor: string): void {
  const el = doc.querySelector(seletor);
  // Só mexe se mudou: trocar o href do manifesto, mesmo para o mesmo valor,
  // faz o Chrome baixar e avaliar o manifesto de novo.
  if (el && el.getAttribute(atributo) !== valor) el.setAttribute(atributo, valor);
}

/** Aponta manifesto, ícone do iPhone, nome e cor da barra para o app da rota. */
export function aplicarAppDaRota(doc: Document, pathname: string): void {
  const app = appDaRota(pathname);
  trocarAtributo(doc, 'link[rel="manifest"]', "href", app.manifest);
  trocarAtributo(doc, 'link[rel="apple-touch-icon"]', "href", app.appleIcon);
  trocarAtributo(doc, 'meta[name="apple-mobile-web-app-title"]', "content", app.appleTitle);
  trocarAtributo(doc, 'meta[name="theme-color"]', "content", app.themeColor);
}

const PRIMEIRA_ROTA_KEY = "cpd_primeira_rota";

/**
 * Guarda a primeira tela aberta nesta janela. Chamar uma vez, antes do
 * primeiro render. O app do admin sempre começa numa tela de /admin; o dos
 * peregrinos começa em "/" e nunca passa por /admin antes (ver AppGuard).
 * O sessionStorage é por janela, então cada app instalado tem o seu.
 */
export function guardarPrimeiraRota(): void {
  try {
    if (!window.sessionStorage.getItem(PRIMEIRA_ROTA_KEY)) {
      window.sessionStorage.setItem(PRIMEIRA_ROTA_KEY, window.location.pathname);
    }
  } catch {
    // sessionStorage bloqueado: abertoPeloAppAdmin cai na tela atual
  }
}

/** A janela de app instalado em que estamos é a do admin (e não a dos peregrinos)? */
export function abertoPeloAppAdmin(): boolean {
  let primeira: string | null = null;
  try {
    primeira = window.sessionStorage.getItem(PRIMEIRA_ROTA_KEY);
  } catch {
    primeira = null;
  }
  return ehRotaAdmin(primeira ?? window.location.pathname);
}
