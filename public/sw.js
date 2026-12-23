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
 *  - Respostas em HTML pedidas como JS/CSS/imagem. O _redirects devolve o
 *    index.html com 200 para qualquer arquivo que não existe (ex.: chunk de
 *    um deploy antigo); guardar isso travaria o erro no cache.
 *
 * Exceção: o leitor de QR do credenciamento (/admin/credenciamento/qr).
 * Ele foi feito para funcionar sem sinal no mosteiro, com a lista guardada
 * no aparelho. Se a equipe recarregar a página sem internet, o SW devolve a
 * última casca do app (index.html) que viu online, em vez da página offline,
 * e o leitor volta a abrir com a lista e a fila que já estão no celular.
 *
 * Para forçar todo mundo a largar o cache antigo, suba a VERSAO. Cuidado:
 * isso apaga também a casca do leitor de QR e do /meu-qr guardada no
 * aparelho, que só volta numa visita online a essas telas.
 */
const VERSAO = "v1";
const CACHE_BASE = `cdp-base-${VERSAO}`;
const CACHE_ESTATICO = `cdp-estatico-${VERSAO}`;
const CACHE_IMAGENS = `cdp-imagens-${VERSAO}`;
const LIMITE_IMAGENS = 60;
// Cada deploy gera JS/CSS com hash novo; sem teto, o cache só cresceria.
const LIMITE_ESTATICO = 150;

/** Telas que abrem offline com a casca do app (ver cabeçalho). */
const ROTAS_COM_CASCA_OFFLINE = [
  "/admin/credenciamento/qr",
  // O QR do peregrino: precisa abrir na fila do mosteiro. Os dados vêm da cópia
  // que a página guarda no celular (src/utils/checkin/myQrCache.ts).
  "/meu-qr",
];
const CHAVE_CASCA = "/__casca-do-app";

const PRE_CACHE = [
  "/offline.html",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/manifest.json",
  // App do admin (ver src/utils/pwa/adminApp.ts): o leitor de QR abre sem
  // sinal no mosteiro, e o app dele aponta para estes.
  "/manifest-admin.json",
  "/icons/admin-icon-192.png",
];

/**
 * O Cloudflare Pages responde /offline.html com um 308 para /offline (URL sem
 * extensão). Uma resposta que veio de redirecionamento não pode responder a
 * uma navegação: o navegador mostra erro de rede no lugar da página. Por isso
 * guarda (e devolve) uma cópia sem a marca de redirecionamento.
 */
async function semRedirecionamento(resp) {
  if (!resp || !resp.redirected) return resp;
  const corpo = await resp.blob();
  // O corpo já vem descomprimido: tamanho e compressão do original não valem.
  const cabecalhos = new Headers(resp.headers);
  cabecalhos.delete("content-length");
  cabecalhos.delete("content-encoding");
  return new Response(corpo, {
    status: resp.status,
    statusText: resp.statusText,
    headers: cabecalhos,
  });
}

// A instalação de uma versão nova do sw.js baixa de novo o PRE_CACHE e grava
// por cima, no mesmo cache: quem tinha a /offline.html redirecionada da
// versão anterior recebe a cópia limpa sem perder a casca do app.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_BASE)
      .then((cache) =>
        // Como o addAll: baixa tudo antes e só grava se nada falhou, para não
        // deixar o cache em uso pela metade.
        Promise.all(
          PRE_CACHE.map(async (caminho) => {
            const resp = await fetch(caminho, { cache: "no-cache" });
            if (!resp.ok) throw new Error(`pré-cache falhou: ${caminho} (${resp.status})`);
            return [caminho, await semRedirecionamento(resp)];
          })
        ).then((baixados) =>
          Promise.all(baixados.map(([caminho, resp]) => cache.put(caminho, resp)))
        )
      )
      .then(() => self.skipWaiting())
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

function ehHtml(resp) {
  return (resp.headers.get("content-type") || "").includes("text/html");
}

/** Só guarda resposta boa e do tipo certo (nunca o index.html do fallback). */
function podeGuardar(resp) {
  return resp.ok && !ehHtml(resp);
}

/**
 * Guarda a casca do app e o JS/CSS que ela carrega. Na primeira visita o SW
 * ainda não controlava a página quando o main.js baixou, então sem isto a
 * casca abriria offline sem o código do app.
 */
async function guardarCasca(resp) {
  const html = await resp.clone().text();
  const base = await caches.open(CACHE_BASE);
  await base.put(CHAVE_CASCA, resp);
  const arquivos = [...html.matchAll(/(?:src|href)="(\/static\/[^"]+)"/g)].map((m) => m[1]);
  const estatico = await caches.open(CACHE_ESTATICO);
  await Promise.all(
    arquivos.map(async (caminho) => {
      if (await estatico.match(caminho)) return;
      try {
        const r = await fetch(caminho);
        if (podeGuardar(r)) await estatico.put(caminho, r);
      } catch {
        // sem rede agora: fica para a próxima visita
      }
    })
  );
}

async function limitarCache(nome, maximo) {
  const cache = await caches.open(nome);
  const chaves = await cache.keys();
  for (let i = 0; i < chaves.length - maximo; i++) {
    await cache.delete(chaves[i]);
  }
}

// A página /meu-qr pede para guardar a casca quando guarda o QR: quem chega
// nela por um link de dentro do site não passa pela navegação abaixo, e sem
// isto a tela não abriria sem sinal. Só aceita mensagens de páginas do site.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "guardar-casca") return;
  const origem = event.source && "url" in event.source ? new URL(event.source.url).origin : null;
  if (origem !== self.location.origin) return;
  event.waitUntil(
    fetch("/", { cache: "no-store" })
      .then((resp) => (resp.ok && ehHtml(resp) ? guardarCasca(resp) : undefined))
      .catch(() => undefined)
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/webhooks")) return;
  if (url.pathname.startsWith("/ort/")) return;
  // Perfil do atalho do iPhone: o Safari precisa receber direto da rede para
  // oferecer a instalação.
  if (url.pathname.endsWith(".mobileconfig")) return;

  // Navegação: rede primeiro, página offline se não houver conexão.
  if (req.mode === "navigate") {
    // "/meu-qr/" (barra no fim, link salvo) é a mesma tela que "/meu-qr".
    const caminho = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
    const comCasca = ROTAS_COM_CASCA_OFFLINE.includes(caminho);
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (comCasca && resp.ok && ehHtml(resp)) {
            event.waitUntil(guardarCasca(resp.clone()));
          }
          return resp;
        })
        .catch(async () => {
          if (comCasca) {
            const casca = await caches.match(CHAVE_CASCA, { cacheName: CACHE_BASE });
            if (casca) return semRedirecionamento(casca);
          }
          const offline = await caches.match("/offline.html", { cacheName: CACHE_BASE });
          // Sem a página guardada, o erro do navegador (Response.error) em vez
          // de undefined, que o respondWith rejeitaria do mesmo jeito.
          return (await semRedirecionamento(offline)) || Response.error();
        })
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
        if (podeGuardar(resp)) {
          cache.put(req, resp.clone()).then(() => limitarCache(CACHE_ESTATICO, LIMITE_ESTATICO));
        }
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
            if (podeGuardar(resp)) {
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
