/**
 * Código do link da equipe (/staff?c=CÓDIGO). O servidor confere em toda rota
 * /api/staff/* (functions/api/staff/_middleware.ts); aqui só guardamos o código
 * da aba e o mandamos no cabeçalho.
 *
 * sessionStorage, e não localStorage: o código vale para esta visita. Quem
 * abrir o site de novo usa o link (ou digita o código) outra vez, e um código
 * trocado pelo admin não fica preso no celular.
 */

const STORAGE_KEY = "staff_code";
export const STAFF_CODE_HEADER = "X-Staff-Code";

export function normalizeStaffCode(raw: string | null | undefined): string {
  return (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Código do link (?c=) ou o já guardado nesta aba. */
export function initialStaffCode(search: string = window.location.search): string | null {
  const fromUrl = normalizeStaffCode(new URLSearchParams(search).get("c"));
  if (fromUrl) {
    rememberStaffCode(fromUrl);
    return fromUrl;
  }
  try {
    return normalizeStaffCode(sessionStorage.getItem(STORAGE_KEY)) || null;
  } catch {
    return null; // navegador que bloqueia armazenamento: vale só o ?c= do link
  }
}

export function rememberStaffCode(code: string | null): void {
  try {
    if (code) sessionStorage.setItem(STORAGE_KEY, code);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem armazenamento, o código fica só na memória da página.
  }
}

/** Erros do servidor que significam "o código não vale". */
export function isStaffCodeError(error: unknown): error is "staff_closed" | "invalid_staff_code" {
  return error === "staff_closed" || error === "invalid_staff_code";
}
