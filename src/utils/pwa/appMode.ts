import { useSyncExternalStore } from "react";
import { isRunningStandalone } from "./platform";

/**
 * "Modo aplicativo": o visual de app que aparece quando o Caminho do Perdão é
 * aberto pelo ícone da tela de início (PWA instalado no iPhone/Android ou o app
 * da Play Store, que abre o site em tela cheia). No navegador comum o site
 * continua exatamente como é.
 *
 * Como sabe que está instalado: `display-mode: standalone` (Android, Chrome,
 * app da Play Store) ou `navigator.standalone` (iPhone). Ver
 * `isRunningStandalone` em ./platform.
 *
 * Prévia sem instalar: `?modo=app` liga o visual de app nesta aba (fica
 * guardado até fechar a aba); `?modo=site` desliga. Serve para conferir as
 * telas no computador e para os testes.
 */

const PREVIEW_KEY = "cpd_modo_app_previa";

function readPreviewFromUrl(): void {
  try {
    const modo = new URLSearchParams(window.location.search).get("modo");
    if (modo === "app") window.sessionStorage.setItem(PREVIEW_KEY, "1");
    if (modo === "site") window.sessionStorage.removeItem(PREVIEW_KEY);
  } catch {
    // sessionStorage bloqueado (modo privado antigo): sem prévia, e tudo bem.
  }
}

function hasPreview(): boolean {
  try {
    return window.sessionStorage.getItem(PREVIEW_KEY) === "1";
  } catch {
    return false;
  }
}

export function isAppMode(): boolean {
  if (typeof window === "undefined") return false;
  return isRunningStandalone(window) || hasPreview();
}

let previewChecked = false;

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  // O Chrome no computador pode "abrir no app" uma aba já aberta: o
  // display-mode muda com a página viva.
  const query = window.matchMedia("(display-mode: standalone)");
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

function getSnapshot(): boolean {
  if (!previewChecked && typeof window !== "undefined") {
    previewChecked = true;
    readPreviewFromUrl();
  }
  return isAppMode();
}

/** true quando o site está aberto como app instalado (ou na prévia). */
export function useAppMode(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
