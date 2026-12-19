/**
 * O QR code de credenciamento (Planning.md, bloco 4; migration 041).
 *
 * O código leva uma URL, e não o token puro: se alguém da equipe apontar a
 * câmera comum do celular para o QR (fora do leitor do painel), o link abre
 * direto na tela de credenciamento, já com a pessoa. Para o peregrino que
 * escaneia o próprio QR, a página pede login de admin e não mostra nada.
 *
 * A mesma regra existe no servidor (`functions/_utils/checkin.ts`).
 */

import { origemDoAdmin } from "../pwa/adminApp";

const TOKEN_RE = /^[0-9a-f]{32}$/;

export const CHECKIN_READER_PATH = "/admin/credenciamento/qr";

/**
 * O link abre uma tela do admin, então em produção aponta para o endereço do
 * app do admin, onde a equipe já está logada (ver utils/pwa/adminApp). O
 * leitor do painel lê qualquer um: só o token importa.
 */
export function checkinQrUrl(token: string, origin = origemDoAdmin()): string {
  return `${origin}${CHECKIN_READER_PATH}?t=${encodeURIComponent(token)}`;
}

/** Token do que a câmera leu (URL do QR ou token puro); null para qualquer outra coisa. */
export function parseCheckinToken(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim();
  const lower = text.toLowerCase();
  if (TOKEN_RE.test(lower)) return lower;
  try {
    const t = (new URL(text).searchParams.get("t") || "").toLowerCase();
    return TOKEN_RE.test(t) ? t : null;
  } catch {
    return null;
  }
}
