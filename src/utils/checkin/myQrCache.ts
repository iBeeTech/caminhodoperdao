/**
 * Cópia do QR de credenciamento guardada no próprio celular do peregrino.
 *
 * A página /meu-qr precisa abrir na fila do Mosteiro de Claraval, onde o sinal
 * é fraco. O service worker devolve a casca do app sem internet, mas os dados
 * da inscrição vêm da API, que nunca entra em cache. Por isso a página guarda
 * aqui o que precisa para desenhar o QR (token, nome, número, caminhada) da
 * última vez que abriu com internet.
 *
 * A cópia é de UMA conta (`email`): "Sair" apaga, e outra pessoa entrando no
 * mesmo celular também (ver signOutUser e setUserToken em userSession.ts).
 * Sessão vencida NÃO apaga: o token dura 30 dias e o login fecha junto com as
 * inscrições, então perder a sessão no dia da caminhada não pode levar o QR.
 *
 * Sem dependências de propósito: userSession importa este arquivo.
 */

const KEY = "meu_qr_v1";

export interface SavedQr {
  /** Dono da cópia (e-mail da conta, minúsculo). */
  email: string;
  token: string;
  name: string;
  registrationNumber: string | null;
  walk: string;
  walkLabel: string;
  eventYear: number;
  /** Epoch ms de quando foi guardado. */
  savedAt: number;
  /**
   * O QR já desenhado (PNG em data URL). Sem sinal, a biblioteca que desenha o
   * QR pode não estar no cache do navegador; a imagem pronta não depende dela.
   */
  imageDataUrl: string | null;
}

export function saveMyQr(value: SavedQr): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // aba anônima ou armazenamento cheio: a página só não abre offline
  }
}

export function readMyQr(): SavedQr | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as SavedQr;
    return typeof value?.token === "string" && typeof value?.email === "string" ? value : null;
  } catch {
    return null;
  }
}

export function clearMyQr(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nada a fazer
  }
}

/**
 * Pede ao service worker para guardar a casca do app (public/sw.js), para
 * /meu-qr abrir sem sinal mesmo quando a pessoa chegou até ela por um link
 * de dentro do site (navegação que não passa pelo service worker).
 */
const SHELL_ASKED_KEY = "meu_qr_casca_pedida_v1";

export function keepAppShellOffline(): void {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    // Uma vez por sessão do navegador: cada pedido baixa o index.html de novo,
    // e quem abre o Meu Caminho várias vezes não precisa pagar isso no 4G.
    if (sessionStorage.getItem(SHELL_ASKED_KEY)) return;
    sessionStorage.setItem(SHELL_ASKED_KEY, "1");
    navigator.serviceWorker.ready
      .then((reg) => reg.active?.postMessage({ type: "guardar-casca" }))
      .catch(() => undefined);
  } catch {
    // sem service worker: a página só não abre offline do zero
  }
}

/** Guarda a cópia e garante a casca do app no service worker. */
export function rememberQrOffline(value: SavedQr): void {
  saveMyQr(value);
  keepAppShellOffline();
}
