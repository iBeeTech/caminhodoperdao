/**
 * Guarda o convite de instalação que o Chrome (Android e computador) oferece.
 *
 * O Chrome dispara `beforeinstallprompt` uma vez por carregamento, logo no
 * início, muitas vezes antes de a tela /instalar montar. Por isso a escuta é
 * ligada no index.tsx, antes do primeiro render, e o evento fica guardado aqui
 * até alguém tocar em "Instalar o app".
 *
 * Só seguramos o mini-aviso do próprio Chrome (preventDefault) quando a pessoa
 * está na /instalar, onde o nosso botão grande faz esse papel. No resto do
 * site o comportamento do Chrome continua o de sempre.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform?: string }>;
}

export type InstallOutcome = "accepted" | "dismissed" | "unavailable";

export interface InstallPromptState {
  /** O Chrome deixou instalar agora com um toque. */
  canPrompt: boolean;
  /**
   * Tela em que o convite chegou. O convite vale para o manifesto que a página
   * apontava naquela hora: chegado fora de /admin, instala o app dos
   * peregrinos, e não o do admin (ver utils/pwa/adminApp).
   */
  capturedPath: string | null;
  /** A instalação terminou nesta visita. */
  installed: boolean;
  /**
   * Tela de onde saiu a instalação (a do convite aceito, ou a aberta quando o
   * Chrome avisou que instalou). Diz qual dos dois apps foi instalado.
   */
  installedPath: string | null;
}

const ROTA_INSTALAR = "/instalar";

let deferred: BeforeInstallPromptEvent | null = null;
let capturedPath: string | null = null;
let installed = false;
let installedPath: string | null = null;
let snapshot: InstallPromptState = {
  canPrompt: false,
  capturedPath: null,
  installed: false,
  installedPath: null,
};
let captured = false;
const listeners = new Set<() => void>();

function notify(): void {
  snapshot = {
    canPrompt: deferred !== null,
    capturedPath: deferred ? capturedPath : null,
    installed,
    installedPath,
  };
  listeners.forEach(l => l());
}

function onBeforeInstallPrompt(event: Event): void {
  if (window.location.pathname.startsWith(ROTA_INSTALAR)) event.preventDefault();
  deferred = event as BeforeInstallPromptEvent;
  capturedPath = window.location.pathname;
  notify();
}

function onAppInstalled(): void {
  // Aceito pelo nosso botão: já sabemos de que tela era o convite.
  if (!installed) installedPath = deferred ? capturedPath : window.location.pathname;
  deferred = null;
  installed = true;
  notify();
}

/** Liga a escuta. Chamar uma vez, antes do primeiro render. */
export function captureInstallPrompt(): void {
  if (captured || typeof window === "undefined") return;
  captured = true;
  window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  window.addEventListener("appinstalled", onAppInstalled);
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInstallPromptState(): InstallPromptState {
  return snapshot;
}

/**
 * Abre a janela "Instalar app?" do Chrome. O convite só vale uma vez: depois
 * de usado (aceito ou recusado) ele some e a página passa a mostrar os passos
 * pelo menu.
 */
export async function promptInstall(): Promise<InstallOutcome> {
  const event = deferred;
  if (!event) return "unavailable";
  const path = capturedPath;
  deferred = null;
  try {
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === "accepted") {
      installed = true;
      installedPath = path;
    }
    return choice.outcome;
  } catch {
    return "unavailable";
  } finally {
    notify();
  }
}

/** Só para testes: volta ao estado inicial. */
export function __resetInstallPromptForTests(): void {
  if (typeof window !== "undefined") {
    window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.removeEventListener("appinstalled", onAppInstalled);
  }
  deferred = null;
  capturedPath = null;
  installed = false;
  installedPath = null;
  captured = false;
  listeners.clear();
  snapshot = { canPrompt: false, capturedPath: null, installed: false, installedPath: null };
}
