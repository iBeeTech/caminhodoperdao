/* Service worker do Caminho do Perdão.
 *
 * Existe para três coisas: o site poder ser instalado (PWA e app Android via
 * TWA), abrir rápido na segunda visita, e mostrar uma página "sem conexão"
 * em vez da tela de erro do navegador — a Quaresma sai à meia-noite e o
 * credenciamento é no mosteiro, onde o sinal é fraco.
 *
 * O que NÃO entra no cache, de propósito:
 *  - /api/* e /webhooks: inscrição, login, pagamento, admin. Dado pessoal e
 *    estado que muda a cada segundo (vagas, status do PIX). Sempre rede.
 *  - Qualquer coisa que não seja GET, e qualquer outra origem (Woovi,
 *    Amplitude, Google Fonts, ViaCEP).
 *  - /ort/ (motor wasm da busca por rosto, dezenas de MB).
 *  - As páginas HTML em si: navegação é sempre rede primeiro. Só se a rede
 *    falhar é que aparece /offline.html. Assim um deploy novo nunca fica
 *    preso atrás de um index.html velho.
 *
 * Para forçar todo mundo a largar o cache antigo, suba a VERSAO.
 */
const VERSAO = "v1";
const CACHE_BASE = `cdp-base-${VERSAO}`;
const CACHE_ESTATICO = `cdp-estatico-${VERSAO}`;
const CACHE_IMAGENS = `cdp-imagens-${VERSAO}`;
const LIMITE_IMAGENS = 60;

const PRE_CACHE = [
  "/offline.html",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/manifest.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_BASE).then((cache) => cache.addAll(PRE_CACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const atuais = [CACHE_BASE, CACHE_ESTATICO, CACHE_IMAGENS];
  event.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes.filter((n) => n.startsWith("cdp-") && !atuais.includes(n)).map((n) => caches.delete(n))
        )
      )
      .then(() => self.clients.claim())
  );
});

function ehImagem(pathname) {
  return /\.(png|jpe?g|webp|avif|gif|svg|ico)$/i.test(pathname);
}

async function limitarCache(nome, maximo) {
  const cache = await caches.open(nome);
  const chaves = await cache.keys();
  for (let i = 0; i < chaves.length - maximo; i++) {
    await cache.delete(chaves[i]);
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/webhooks")) return;
  if (url.pathname.startsWith("/ort/")) return;

  // Navegação: rede primeiro, página offline se não houver conexão.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match("/offline.html", { cacheName: CACHE_BASE }))
    );
    return;
  }

  // JS/CSS do build do CRA: nome com hash, nunca muda. Cache primeiro.
  if (url.pathname.startsWith("/static/")) {
    event.respondWith(
      caches.open(CACHE_ESTATICO).then(async (cache) => {
        const salvo = await cache.match(req);
        if (salvo) return salvo;
        const resp = await fetch(req);
        if (resp.ok) cache.put(req, resp.clone());
        return resp;
      })
    );
    return;
  }

  // Imagens do próprio site: mostra a do cache e atualiza por trás.
  if (ehImagem(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_IMAGENS).then(async (cache) => {
        // caches.match (e não cache.match): os ícones pré-carregados moram no
        // CACHE_BASE, e a página offline precisa deles sem rede.
        const salvo = await caches.match(req);
        const daRede = fetch(req)
          .then((resp) => {
            if (resp.ok) {
              cache.put(req, resp.clone()).then(() => limitarCache(CACHE_IMAGENS, LIMITE_IMAGENS));
            }
            return resp;
          })
          .catch(() => salvo || Response.error());
        return salvo || daRede;
      })
    );
  }
});
