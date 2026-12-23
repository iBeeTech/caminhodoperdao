/**
 * Descobre em que aparelho e em que navegador a página /instalar foi aberta.
 *
 * Cada caso pede uma instrução diferente:
 *  - Android com Chrome: o próprio navegador oferece a instalação (botão).
 *  - iPhone/iPad: a Apple não deixa site nenhum se instalar sozinho; só pelo
 *    menu Compartilhar > Adicionar à Tela de Início.
 *  - Navegador embutido de app (WhatsApp, Instagram, Facebook...): não instala
 *    nada. A pessoa precisa abrir o link no Chrome ou no Safari primeiro.
 *
 * A função é pura (recebe os dados do navigator) para poder ser testada.
 */

export type DeviceOs = "android" | "ios" | "other";

export type InAppBrowser = "whatsapp" | "instagram" | "facebook" | "other" | null;

export interface PlatformInfo {
  os: DeviceOs;
  /** Navegador embutido de outro app, ou null se for um navegador de verdade. */
  inAppBrowser: InAppBrowser;
  /** iPhone/iPad em outro navegador que não o Safari (Chrome, Firefox, Edge). */
  iosNotSafari: boolean;
  /**
   * Android em outro navegador que não o Chrome (Samsung Internet, Firefox,
   * Mi Browser...). Os menus mudam de um para outro; a página manda abrir no
   * Chrome em vez de descrever cada um.
   */
  androidNotChrome: boolean;
}

export interface NavigatorLike {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}

function detectOs(nav: NavigatorLike): DeviceOs {
  const ua = nav.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  // iPadOS 13+ se apresenta como Mac. O que entrega é a tela de toque.
  if (nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

function detectInApp(ua: string, os: DeviceOs): InAppBrowser {
  if (/WhatsApp/i.test(ua)) return "whatsapp";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) return "facebook";
  // Outros apps (Messenger, LinkedIn, TikTok, Line...) usam WebView. No Android
  // ela se marca com "; wv)"; no iPhone, falta a palavra Safari no fim.
  if (os === "android" && /;\s*wv\)/i.test(ua)) return "other";
  if (/Line\/|MicroMessenger|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Snapchat/i.test(ua)) return "other";
  if (os === "ios" && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua)) {
    return "other";
  }
  return null;
}

export function detectPlatform(nav: NavigatorLike): PlatformInfo {
  const os = detectOs(nav);
  const inAppBrowser = detectInApp(nav.userAgent, os);
  const iosNotSafari = os === "ios" && inAppBrowser === null && /CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|Ddg\//i.test(nav.userAgent);
  const androidNotChrome =
    os === "android" &&
    inAppBrowser === null &&
    /SamsungBrowser|Firefox\/|MiuiBrowser|XiaoMi|EdgA\/|OPR\/|UCBrowser|YaBrowser|HuaweiBrowser|HeyTapBrowser|DuckDuckGo|Brave/i.test(
      nav.userAgent
    );
  return { os, inAppBrowser, iosNotSafari, androidNotChrome };
}

/** Nome do app embutido, para a frase "Você abriu pelo WhatsApp". */
export function inAppBrowserName(inApp: InAppBrowser): string {
  switch (inApp) {
    case "whatsapp":
      return "WhatsApp";
    case "instagram":
      return "Instagram";
    case "facebook":
      return "Facebook";
    default:
      return "outro aplicativo";
  }
}

/**
 * Link que, no Android, pede ao sistema para abrir a página no Chrome.
 * Funciona a partir da maioria dos navegadores embutidos; se o Chrome não
 * estiver instalado, o Android abre o navegador padrão (browser_fallback_url).
 */
export function chromeIntentUrl(pageUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const semEsquema = `${url.host}${url.pathname}${url.search}`;
  const fallback = encodeURIComponent(url.toString());
  return `intent://${semEsquema}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}

/** O site já está aberto como app instalado (tela cheia, sem barra do navegador)? */
export function isRunningStandalone(win: Pick<Window, "matchMedia"> & { navigator: Navigator }): boolean {
  const iosStandalone = (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
  let displayStandalone = false;
  try {
    // Só "standalone", que é o display do manifest. "fullscreen" casaria
    // também com o F11 do computador, sem app instalado nenhum.
    displayStandalone =
      typeof win.matchMedia === "function" && win.matchMedia("(display-mode: standalone)").matches;
  } catch {
    displayStandalone = false;
  }
  return iosStandalone || displayStandalone;
}
