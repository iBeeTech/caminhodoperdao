import { TERMS_VERSION } from "../../data/termos";
import { authorizedRequest } from "../../pages/Peregrino/api";

/**
 * Aceite dos termos. A cópia no aparelho evita perguntar ao servidor a cada
 * página e vale por conta e por versão; a prova fica no servidor.
 */
const CACHE_KEY = "cpd_termos_aceitos";
const cacheValue = (email: string) => `${email}|${TERMS_VERSION}`;

export function aceitouNesteAparelho(email: string): boolean {
  return window.localStorage.getItem(CACHE_KEY) === cacheValue(email);
}

function guardar(email: string): void {
  window.localStorage.setItem(CACHE_KEY, cacheValue(email));
}

/** true = já aceitou a versão que esta tela conhece. */
export async function consultarAceite(email: string): Promise<boolean> {
  const { accepted } = await authorizedRequest<{ accepted: boolean }>("/api/me/termos");
  if (accepted) guardar(email);
  return accepted;
}

export async function registrarAceite(email: string): Promise<void> {
  await authorizedRequest("/api/me/termos", {
    method: "POST",
    body: JSON.stringify({ version: TERMS_VERSION }),
  });
  guardar(email);
}
