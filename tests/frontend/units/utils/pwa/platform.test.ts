/**
 * Página /instalar: qual instrução cada aparelho recebe.
 *
 * Errar aqui é mandar um idoso procurar um botão que não existe no celular
 * dele. Os user agents abaixo são de aparelhos reais (versões arredondadas).
 */

import {
  chromeIntentUrl,
  detectPlatform,
  inAppBrowserName,
  isRunningStandalone,
} from "../../../../../src/utils/pwa/platform";

const UA = {
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidSamsung:
    "Mozilla/5.0 (Linux; Android 13; SM-A325M) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  androidWhatsApp:
    "Mozilla/5.0 (Linux; Android 14; moto g54 5G Build/U1TDS34.94; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.25.78",
  androidInstagram:
    "Mozilla/5.0 (Linux; Android 13; SM-A135M Build/TP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 361.0.0.35.82 Android",
  androidFacebook:
    "Mozilla/5.0 (Linux; Android 12; SM-A125M Build/SP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.0;]",
  androidOutroWebView:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36",
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iphoneInstagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 361.0.0.30.85 (iPhone14,7; iOS 18_1; pt_BR)",
  iphoneFacebook:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0;FBDV/iPhone14,7]",
  iphoneWebViewSemNome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  ipadComoMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  windowsChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("detectPlatform", () => {
  it("Chrome no Android: navegador de verdade, pode instalar", () => {
    expect(detectPlatform({ userAgent: UA.androidChrome })).toEqual({
      os: "android",
      inAppBrowser: null,
      iosNotSafari: false,
      androidNotChrome: false,
    });
  });

  it("Samsung Internet é navegador de verdade, mas não é o Chrome", () => {
    expect(detectPlatform({ userAgent: UA.androidSamsung })).toMatchObject({
      os: "android",
      inAppBrowser: null,
      androidNotChrome: true,
    });
  });

  it("reconhece o navegador embutido do WhatsApp, Instagram e Facebook no Android", () => {
    expect(detectPlatform({ userAgent: UA.androidWhatsApp })).toMatchObject({ os: "android", inAppBrowser: "whatsapp" });
    expect(detectPlatform({ userAgent: UA.androidInstagram }).inAppBrowser).toBe("instagram");
    expect(detectPlatform({ userAgent: UA.androidFacebook }).inAppBrowser).toBe("facebook");
  });

  it("trata outra WebView do Android (marca ; wv) como app embutido", () => {
    expect(detectPlatform({ userAgent: UA.androidOutroWebView }).inAppBrowser).toBe("other");
  });

  it("Safari no iPhone: navegador de verdade", () => {
    expect(detectPlatform({ userAgent: UA.iphoneSafari })).toEqual({
      os: "ios",
      inAppBrowser: null,
      iosNotSafari: false,
      androidNotChrome: false,
    });
  });

  it("Chrome no iPhone não é app embutido, mas avisa que não é o Safari", () => {
    expect(detectPlatform({ userAgent: UA.iphoneChrome })).toEqual({
      os: "ios",
      inAppBrowser: null,
      iosNotSafari: true,
      androidNotChrome: false,
    });
  });

  it("app do Google e DuckDuckGo no iPhone também não são o Safari", () => {
    const base =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
    const google = `${base} GSA/345.0.692110428 Mobile/15E148 Safari/604.1`;
    const ddg = `${base} Version/18.1 Mobile/15E148 Ddg/18.1 Safari/604.1`;
    expect(detectPlatform({ userAgent: google }).iosNotSafari).toBe(true);
    expect(detectPlatform({ userAgent: ddg }).iosNotSafari).toBe(true);
  });

  it("reconhece Instagram, Facebook e WebView sem nome no iPhone", () => {
    expect(detectPlatform({ userAgent: UA.iphoneInstagram }).inAppBrowser).toBe("instagram");
    expect(detectPlatform({ userAgent: UA.iphoneFacebook }).inAppBrowser).toBe("facebook");
    expect(detectPlatform({ userAgent: UA.iphoneWebViewSemNome }).inAppBrowser).toBe("other");
  });

  it("iPad que se apresenta como Mac conta como iPhone/iPad pela tela de toque", () => {
    expect(detectPlatform({ userAgent: UA.ipadComoMac, platform: "MacIntel", maxTouchPoints: 5 }).os).toBe("ios");
    expect(detectPlatform({ userAgent: UA.ipadComoMac, platform: "MacIntel", maxTouchPoints: 0 }).os).toBe("other");
  });

  it("computador cai em other", () => {
    expect(detectPlatform({ userAgent: UA.windowsChrome })).toEqual({
      os: "other",
      inAppBrowser: null,
      iosNotSafari: false,
      androidNotChrome: false,
    });
  });
});

describe("inAppBrowserName", () => {
  it("dá o nome do app para a frase do aviso", () => {
    expect(inAppBrowserName("whatsapp")).toBe("WhatsApp");
    expect(inAppBrowserName("instagram")).toBe("Instagram");
    expect(inAppBrowserName("facebook")).toBe("Facebook");
    expect(inAppBrowserName("other")).toBe("outro aplicativo");
  });
});

describe("chromeIntentUrl", () => {
  it("monta o link que abre a página no Chrome, com volta para o navegador padrão", () => {
    const url = chromeIntentUrl("https://caminhodoperdao.com.br/instalar");
    expect(url).toBe(
      "intent://caminhodoperdao.com.br/instalar#Intent;scheme=https;package=com.android.chrome;" +
        "S.browser_fallback_url=https%3A%2F%2Fcaminhodoperdao.com.br%2Finstalar;end"
    );
  });

  it("recusa endereço sem https ou inválido", () => {
    expect(chromeIntentUrl("http://localhost:3000/instalar")).toBeNull();
    expect(chromeIntentUrl("não é url")).toBeNull();
  });
});

describe("isRunningStandalone", () => {
  const win = (matches: Record<string, boolean>, standalone?: boolean) =>
    ({
      matchMedia: (q: string) => ({ matches: Boolean(matches[q]) }),
      navigator: { standalone } as unknown as Navigator,
    } as unknown as Pick<Window, "matchMedia"> & { navigator: Navigator });

  it("tela cheia (F11 no computador) não conta como app instalado", () => {
    expect(isRunningStandalone(win({ "(display-mode: fullscreen)": true }))).toBe(false);
  });

  it("reconhece o app aberto pela tela inicial", () => {
    expect(isRunningStandalone(win({ "(display-mode: standalone)": true }))).toBe(true);
    expect(isRunningStandalone(win({}, true))).toBe(true);
  });

  it("no navegador comum, não está instalado", () => {
    expect(isRunningStandalone(win({}))).toBe(false);
  });
});
