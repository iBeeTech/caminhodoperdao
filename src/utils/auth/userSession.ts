// Fonte única do token do peregrino no localStorage.
//
// Espelha adminSession.ts, mas com chave PRÓPRIA: o admin e o peregrino são
// sessões distintas, com papéis distintos no token, e o servidor recusa um no
// lugar do outro. Guardar os dois na mesma chave faria o login de um derrubar a
// sessão do outro em quem usa as duas coisas — o caso do próprio organizador.
import { clearMyQr, readMyQr } from "../checkin/myQrCache";

const STORAGE_KEY = "peregrino_jwt";
const SESSION_EVENT = "peregrino-session-change";

export function getUserToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(STORAGE_KEY);
}

function notify(): void {
  window.dispatchEvent(new Event(SESSION_EVENT));
}

/**
 * E-mail gravado no token, sem olhar a validade: serve para saber DE QUEM é a
 * sessão, não se ela vale (quem decide isso é o servidor).
 */
export function emailFromUserToken(token: string | null): string | null {
  if (!token) return null;
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const padded = `${payload}${"=".repeat((4 - (payload.length % 4)) % 4)}`
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    // UTF-8, como o servidor grava (TextEncoder): e-mail com acento precisa
    // bater com o da API, senão a cópia do QR nunca é reconhecida como desta conta.
    const utf8 = decodeURIComponent(
      Array.from(atob(padded), (ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, "0")}`).join("")
    );
    const parsed = JSON.parse(utf8) as { email?: unknown };
    return typeof parsed.email === "string" ? parsed.email.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

export function setUserToken(token: string): void {
  // Outra pessoa entrou neste celular: o QR guardado da anterior sai na hora.
  const saved = readMyQr();
  if (saved && saved.email !== emailFromUserToken(token)) clearMyQr();
  localStorage.setItem(STORAGE_KEY, token);
  notify();
}

/**
 * Apaga só o token. Usado também quando o servidor responde 401 (sessão
 * vencida), e por isso NÃO apaga o QR guardado: o token vence em 30 dias, as
 * inscrições fecham antes da caminhada, e quem perdesse a sessão no dia
 * perderia junto o único QR que tem no celular.
 */
export function clearUserToken(): void {
  localStorage.removeItem(STORAGE_KEY);
  notify();
}

/**
 * Sair da conta (botão "Sair"): apaga o token E o QR guardado, para o código
 * de uma pessoa não aparecer para quem usar o celular depois.
 */
export function signOutUser(): void {
  clearMyQr();
  clearUserToken();
}

/** Reage ao login/logout desta aba (SESSION_EVENT) e das outras ("storage"). */
export function subscribeUserSession(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) onChange();
  };
  window.addEventListener(SESSION_EVENT, onChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(SESSION_EVENT, onChange);
    window.removeEventListener("storage", handleStorage);
  };
}
