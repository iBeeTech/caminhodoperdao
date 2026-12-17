/**
 * Cópia do QR de credenciamento guardada no próprio celular do peregrino.
 *
 * A página /meu-qr precisa abrir na fila do Mosteiro de Claraval, onde o sinal
 * é fraco. O service worker devolve a casca do app sem internet, mas os dados
 * da inscrição vêm da API, que nunca entra em cache. Por isso a página guarda
 * aqui o que precisa para desenhar o QR (token, nome, número, caminhada) da
 * última vez que abriu com internet.
 *
 * Sem dependências de propósito: `clearUserToken` (sair da conta) apaga esta
 * cópia, para o QR de uma pessoa não aparecer para quem usar o celular depois.
 */

const KEY = "meu_qr_v1";

export interface SavedQr {
  token: string;
  name: string;
  registrationNumber: string | null;
  walk: string;
  walkLabel: string;
  eventYear: number;
  /** Epoch ms de quando foi guardado. */
  savedAt: number;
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
    return typeof value?.token === "string" ? value : null;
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
